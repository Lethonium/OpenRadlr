//! Bearer authentication for the REST API and MCP endpoints (used by future
//! `/api/v1` and `/mcp` handlers). Reads only `Authorization: Bearer …`, never
//! cookies or query parameters, and sends no CORS headers.
//!
//! See [RFC 6750](https://www.rfc-editor.org/rfc/rfc6750) for the challenges.

use crate::service::{IdService, Scope, TokenAuth, TOKEN_PREFIX};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

/// Why a bearer request was refused.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BearerError {
    /// No `Authorization` header was sent.
    Missing,
    /// Malformed header, unknown or revoked token.
    Invalid,
    /// A valid token that lacks the required scope(s).
    InsufficientScope(Vec<Scope>),
    Internal,
}

impl BearerError {
    pub fn status(&self) -> StatusCode {
        match self {
            Self::Missing | Self::Invalid => StatusCode::UNAUTHORIZED,
            Self::InsufficientScope(_) => StatusCode::FORBIDDEN,
            Self::Internal => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    pub fn code(&self) -> &'static str {
        match self {
            Self::Missing | Self::Invalid => "invalid_token",
            Self::InsufficientScope(_) => "insufficient_scope",
            Self::Internal => "internal",
        }
    }

    /// The `WWW-Authenticate` value, or `None` for an internal failure.
    pub fn challenge(&self) -> Option<String> {
        let base = format!("Bearer realm=\"{}\"", "OpenRadlr");
        match self {
            Self::Missing => Some(base),
            Self::Invalid => Some(format!("{base}, error=\"invalid_token\"")),
            Self::InsufficientScope(scopes) => {
                let mut scopes = scopes.clone();
                scopes.sort();
                scopes.dedup();
                let list = scopes.iter().map(|scope| scope.as_str()).collect::<Vec<_>>().join(" ");
                Some(format!("{base}, error=\"insufficient_scope\", scope=\"{list}\""))
            }
            Self::Internal => None,
        }
    }
}

impl IntoResponse for BearerError {
    fn into_response(self) -> Response {
        let mut response = (self.status(), Json(json!({ "error": self.code() }))).into_response();
        let headers = response.headers_mut();
        headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
        if let Some(challenge) = self.challenge() {
            if let Ok(value) = HeaderValue::from_str(&challenge) {
                headers.insert(header::WWW_AUTHENTICATE, value);
            }
        }
        response
    }
}

/// Whether `token` has the shape of a token this server issues.
pub fn valid_token(token: &str) -> bool {
    let Some(random) = token.strip_prefix(TOKEN_PREFIX) else {
        return false;
    };
    random.len() == 43
        && random
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// The bearer token from exactly one `Authorization` header.
fn bearer_token(headers: &HeaderMap) -> Result<&str, BearerError> {
    let mut values = headers.get_all(header::AUTHORIZATION).iter();
    let value = values.next().ok_or(BearerError::Missing)?;
    if values.next().is_some() {
        return Err(BearerError::Invalid);
    }
    let value = value.to_str().map_err(|_| BearerError::Invalid)?;
    let (scheme, token) = value.split_once(' ').ok_or(BearerError::Invalid)?;
    if !scheme.eq_ignore_ascii_case("bearer") || token.contains(char::is_whitespace) || !valid_token(token) {
        return Err(BearerError::Invalid);
    }
    Ok(token)
}

/// Authenticates the request's bearer token and requires every scope in `required`.
pub fn authenticate(service: &IdService, headers: &HeaderMap, required: &[Scope]) -> Result<TokenAuth, BearerError> {
    let token = bearer_token(headers)?;
    let auth = service
        .authenticate_token(token)
        .map_err(|_| BearerError::Internal)?
        .ok_or(BearerError::Invalid)?;
    let mut missing: Vec<Scope> = required.iter().copied().filter(|scope| !auth.has(*scope)).collect();
    missing.sort();
    missing.dedup();
    if !missing.is_empty() {
        return Err(BearerError::InsufficientScope(missing));
    }
    Ok(auth)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::service::testing::fixture;
    use http_body_util::BodyExt as _;

    fn header(value: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(header::AUTHORIZATION, HeaderValue::from_str(value).unwrap());
        headers
    }

    #[test]
    fn only_a_well_formed_issued_token_is_accepted() {
        let token = format!("{TOKEN_PREFIX}{}", "A".repeat(43));
        assert!(valid_token(&token));
        assert!(!valid_token(&format!("{TOKEN_PREFIX}{}", "A".repeat(42))));
        assert!(!valid_token(&format!("{TOKEN_PREFIX}{}", "A".repeat(44))));
        assert!(!valid_token(&format!("{TOKEN_PREFIX}{}", "A".repeat(42) + "!")));
        assert!(!valid_token(&format!("orad_{}", "A".repeat(43))));
        assert!(!valid_token(&format!("{TOKEN_PREFIX}{}", "A".repeat(42) + "=")));
    }

    #[test]
    fn the_authorization_header_is_parsed_strictly() {
        let token = format!("{TOKEN_PREFIX}{}", "A".repeat(43));
        assert_eq!(bearer_token(&HeaderMap::new()).unwrap_err(), BearerError::Missing);
        assert_eq!(bearer_token(&header(&format!("Bearer {token}"))).unwrap(), token);
        assert_eq!(bearer_token(&header(&format!("bearer {token}"))).unwrap(), token);
        assert_eq!(
            bearer_token(&header(&format!("Bearer  {token}"))).unwrap_err(),
            BearerError::Invalid
        );
        assert_eq!(
            bearer_token(&header(&format!("Bearer\t{token}"))).unwrap_err(),
            BearerError::Invalid
        );
        assert_eq!(
            bearer_token(&header(&format!("Basic {token}"))).unwrap_err(),
            BearerError::Invalid
        );
        assert_eq!(bearer_token(&header("Bearer ")).unwrap_err(), BearerError::Invalid);
        assert_eq!(bearer_token(&header("Bearer")).unwrap_err(), BearerError::Invalid);
        assert_eq!(
            bearer_token(&header(&format!("Bearer {token} extra"))).unwrap_err(),
            BearerError::Invalid
        );
        let mut two = header(&format!("Bearer {token}"));
        two.append(
            header::AUTHORIZATION,
            HeaderValue::from_str(&format!("Bearer {token}")).unwrap(),
        );
        assert_eq!(bearer_token(&two).unwrap_err(), BearerError::Invalid);
    }

    #[tokio::test]
    async fn a_missing_header_gets_a_bare_bearer_challenge() {
        let f = fixture();
        let error = authenticate(&f.service, &HeaderMap::new(), &[Scope::Read]).unwrap_err();
        assert_eq!(error, BearerError::Missing);
        let response = error.into_response();
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
        assert_eq!(
            response.headers()[header::WWW_AUTHENTICATE],
            "Bearer realm=\"OpenRadlr\""
        );
        assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
        assert!(!response.headers().contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN));
        let body = response.into_body().collect().await.unwrap().to_bytes();
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&body).unwrap(),
            json!({"error": "invalid_token"})
        );
    }

    #[tokio::test]
    async fn unknown_and_revoked_tokens_are_the_same_invalid_token_answer() {
        let f = fixture();
        let signed_in = f.sign_in("anna@example.org").await;
        let created = f
            .service
            .create_token(&signed_in.account, "Laptop", &[Scope::Read])
            .unwrap();
        let token = created.secret.expose().to_owned();
        assert!(authenticate(&f.service, &header(&format!("Bearer {token}")), &[Scope::Read]).is_ok());
        f.service.revoke_token(&signed_in.account, &created.info.id).unwrap();
        let revoked = authenticate(&f.service, &header(&format!("Bearer {token}")), &[Scope::Read]).unwrap_err();
        let unknown_token = format!("{TOKEN_PREFIX}{}", "A".repeat(43));
        let unknown =
            authenticate(&f.service, &header(&format!("Bearer {unknown_token}")), &[Scope::Read]).unwrap_err();
        assert_eq!(revoked, BearerError::Invalid);
        assert_eq!(unknown, BearerError::Invalid);
        let response = revoked.into_response();
        assert_eq!(
            response.headers()[header::WWW_AUTHENTICATE],
            "Bearer realm=\"OpenRadlr\", error=\"invalid_token\""
        );
    }

    #[tokio::test]
    async fn a_missing_scope_is_403_and_names_it() {
        let f = fixture();
        let signed_in = f.sign_in("anna@example.org").await;
        let created = f
            .service
            .create_token(&signed_in.account, "MCP", &[Scope::WorkoutsWrite])
            .unwrap();
        let headers = header(&format!("Bearer {}", created.secret.expose()));
        let auth = authenticate(&f.service, &headers, &[Scope::WorkoutsWrite]).unwrap();
        assert_eq!(auth.account.id, signed_in.account.id);
        assert_eq!(auth.scopes, vec![Scope::WorkoutsWrite]);
        let error = authenticate(&f.service, &headers, &[Scope::Read]).unwrap_err();
        assert_eq!(error, BearerError::InsufficientScope(vec![Scope::Read]));
        let response = error.into_response();
        assert_eq!(response.status(), StatusCode::FORBIDDEN);
        assert_eq!(
            response.headers()[header::WWW_AUTHENTICATE],
            "Bearer realm=\"OpenRadlr\", error=\"insufficient_scope\", scope=\"read\""
        );
        assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    }

    #[tokio::test]
    async fn the_secret_is_redacted_in_debug_output() {
        let f = fixture();
        let signed_in = f.sign_in("anna@example.org").await;
        let created = f
            .service
            .create_token(&signed_in.account, "Script", &[Scope::Read])
            .unwrap();
        let debug = format!("{created:?}");
        assert!(!debug.contains(created.secret.expose()));
        assert!(debug.contains("TokenSecret(redacted)"));
    }
}
