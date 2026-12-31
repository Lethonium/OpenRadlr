//! Structured workouts: the editor's block model, its limits and the canonical bike
//! `.zwo` form. The client (`ride/workout.js`, `ride/workoutBuilder.js`) and the
//! account service share the golden fixtures in `client/test/fixtures/workouts.json`,
//! so the two sides cannot drift.

use serde_json::{Map, Value};

/// The most expanded segments one workout may have.
pub const MAX_SEGMENTS: u64 = 500;
/// The longest workout, in seconds (6 hours).
pub const MAX_DURATION_S: u64 = 6 * 3600;
/// The longest workout name, in characters.
pub const MAX_NAME_CHARS: usize = 80;
/// The longest workout description, in characters.
pub const MAX_DESCRIPTION_CHARS: usize = 500;
const MAX_POWER: f64 = 3.0;
const MAX_CADENCE: u32 = 250;

/// Why a workout or its ZWO was refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WorkoutError {
    NoBlocks,
    TooManySegments,
    BadDuration,
    BadPower,
    BadCadence,
    BadRepeat,
    TooLong,
    BadName,
    BadDescription,
    UnknownKind,
    /// Missing or wrongly typed fields.
    BadShape,
    NotZwo,
    NoSection,
}

impl WorkoutError {
    /// The stable code the API reports.
    pub fn code(self) -> &'static str {
        match self {
            Self::NoBlocks => "no_blocks",
            Self::TooManySegments => "too_many_segments",
            Self::BadDuration => "bad_duration",
            Self::BadPower => "bad_power",
            Self::BadCadence => "bad_cadence",
            Self::BadRepeat => "bad_repeat",
            Self::TooLong => "too_long",
            Self::BadName => "bad_name",
            Self::BadDescription => "bad_description",
            Self::UnknownKind => "unknown_kind",
            Self::BadShape => "bad_workout",
            Self::NotZwo => "not_zwo",
            Self::NoSection => "no_section",
        }
    }
}

impl std::fmt::Display for WorkoutError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.code())
    }
}

impl std::error::Error for WorkoutError {}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BlockKind {
    Warmup,
    Cooldown,
    Ramp,
    Steady,
    Intervals,
    FreeRide,
    MaxEffort,
}

impl BlockKind {
    fn parse(name: &str) -> Option<Self> {
        match name {
            "warmup" => Some(Self::Warmup),
            "cooldown" => Some(Self::Cooldown),
            "ramp" => Some(Self::Ramp),
            "steady" => Some(Self::Steady),
            "intervals" => Some(Self::Intervals),
            "freeRide" => Some(Self::FreeRide),
            "maxEffort" => Some(Self::MaxEffort),
            _ => None,
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Warmup => "warmup",
            Self::Cooldown => "cooldown",
            Self::Ramp => "ramp",
            Self::Steady => "steady",
            Self::Intervals => "intervals",
            Self::FreeRide => "freeRide",
            Self::MaxEffort => "maxEffort",
        }
    }
}

/// One grouped block of the editor model. Power is a fraction of FTP.
#[derive(Debug, Clone, PartialEq)]
pub struct Block {
    pub kind: BlockKind,
    pub duration_s: f64,
    pub from: Option<f64>,
    pub to: Option<f64>,
    pub repeat: Option<u32>,
    pub off_s: Option<f64>,
    pub cadence: Option<u32>,
    pub off_cadence: Option<u32>,
}

/// A validated workout with its grouped blocks.
#[derive(Debug, Clone, PartialEq)]
pub struct Workout {
    pub name: String,
    pub description: String,
    pub blocks: Vec<Block>,
}

/// Reads the API's block model: `{name, description?, blocks: [...]}`.
pub fn from_json(value: &Value) -> Result<Workout, WorkoutError> {
    let object = value.as_object().ok_or(WorkoutError::BadShape)?;
    let name = object
        .get("name")
        .and_then(Value::as_str)
        .ok_or(WorkoutError::BadName)?;
    if name.is_empty() || name.chars().count() > MAX_NAME_CHARS {
        return Err(WorkoutError::BadName);
    }
    let description = match object.get("description") {
        None | Some(Value::Null) => "",
        Some(Value::String(text)) => text.as_str(),
        Some(_) => return Err(WorkoutError::BadDescription),
    };
    if description.chars().count() > MAX_DESCRIPTION_CHARS {
        return Err(WorkoutError::BadDescription);
    }
    let blocks = object
        .get("blocks")
        .and_then(Value::as_array)
        .ok_or(WorkoutError::BadShape)?;
    if blocks.is_empty() {
        return Err(WorkoutError::NoBlocks);
    }
    let mut parsed = Vec::with_capacity(blocks.len());
    for block in blocks {
        parsed.push(block_from_json(block)?);
    }
    validate_blocks(&parsed)?;
    Ok(Workout {
        name: name.to_owned(),
        description: description.to_owned(),
        blocks: parsed,
    })
}

fn block_from_json(value: &Value) -> Result<Block, WorkoutError> {
    let object = value.as_object().ok_or(WorkoutError::BadShape)?;
    let kind_name = object
        .get("kind")
        .and_then(Value::as_str)
        .ok_or(WorkoutError::BadShape)?;
    let kind = BlockKind::parse(kind_name).ok_or(WorkoutError::UnknownKind)?;
    let duration_s = number_field(object, "durationS")?.ok_or(WorkoutError::BadDuration)?;
    let cadence = cadence_field(object, "cadence")?;
    let off_cadence = cadence_field(object, "offCadence")?;
    let mut block = Block {
        kind,
        duration_s,
        from: None,
        to: None,
        repeat: None,
        off_s: None,
        cadence,
        off_cadence,
    };
    match kind {
        BlockKind::Steady => {
            block.from = Some(number_field(object, "from")?.ok_or(WorkoutError::BadPower)?);
            block.to = block.from;
        }
        BlockKind::Warmup | BlockKind::Cooldown | BlockKind::Ramp => {
            block.from = Some(number_field(object, "from")?.ok_or(WorkoutError::BadPower)?);
            block.to = Some(number_field(object, "to")?.ok_or(WorkoutError::BadPower)?);
        }
        BlockKind::FreeRide | BlockKind::MaxEffort => {}
        BlockKind::Intervals => {
            block.from = Some(number_field(object, "from")?.ok_or(WorkoutError::BadPower)?);
            block.to = Some(number_field(object, "to")?.ok_or(WorkoutError::BadPower)?);
            block.off_s = Some(number_field(object, "offS")?.unwrap_or(0.0));
            let repeat = number_field(object, "repeat")?.ok_or(WorkoutError::BadRepeat)?;
            if !repeat.is_finite() || repeat.fract() != 0.0 || repeat < 1.0 {
                return Err(WorkoutError::BadRepeat);
            }
            if repeat > MAX_SEGMENTS as f64 {
                return Err(WorkoutError::TooManySegments);
            }
            block.repeat = Some(repeat as u32);
        }
    }
    validate_block(&block)?;
    Ok(block)
}

fn number_field(object: &Map<String, Value>, key: &str) -> Result<Option<f64>, WorkoutError> {
    match object.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Number(number)) => Ok(Some(
            number
                .as_f64()
                .filter(|value| value.is_finite())
                .ok_or(WorkoutError::BadShape)?,
        )),
        Some(_) => Err(WorkoutError::BadShape),
    }
}

fn cadence_field(object: &Map<String, Value>, key: &str) -> Result<Option<u32>, WorkoutError> {
    let value = match object.get(key) {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::Number(number)) => number
            .as_f64()
            .filter(|value| value.is_finite())
            .ok_or(WorkoutError::BadCadence)?,
        Some(_) => return Err(WorkoutError::BadCadence),
    };
    if value.fract() != 0.0 || value < 1.0 || value > MAX_CADENCE as f64 {
        return Err(WorkoutError::BadCadence);
    }
    Ok(Some(value as u32))
}

fn validate_power(power: f64) -> Result<(), WorkoutError> {
    if power.is_finite() && (0.0..=MAX_POWER).contains(&power) {
        Ok(())
    } else {
        Err(WorkoutError::BadPower)
    }
}

fn validate_cadence(cadence: Option<u32>) -> Result<(), WorkoutError> {
    match cadence {
        Some(value) if (1..=MAX_CADENCE).contains(&value) => Ok(()),
        Some(_) => Err(WorkoutError::BadCadence),
        None => Ok(()),
    }
}

fn validate_block(block: &Block) -> Result<(), WorkoutError> {
    validate_cadence(block.cadence)?;
    validate_cadence(block.off_cadence)?;
    match block.kind {
        BlockKind::Steady | BlockKind::Warmup | BlockKind::Cooldown | BlockKind::Ramp => {
            validate_power(block.from.ok_or(WorkoutError::BadPower)?)?;
            validate_power(block.to.unwrap_or(block.from.ok_or(WorkoutError::BadPower)?))?;
        }
        BlockKind::FreeRide | BlockKind::MaxEffort => {}
        BlockKind::Intervals => {
            validate_power(block.from.ok_or(WorkoutError::BadPower)?)?;
            validate_power(block.to.ok_or(WorkoutError::BadPower)?)?;
            if block.repeat.unwrap_or(0) == 0 {
                return Err(WorkoutError::BadRepeat);
            }
            let off_s = block.off_s.unwrap_or(0.0);
            if !off_s.is_finite() || off_s < 0.0 {
                return Err(WorkoutError::BadDuration);
            }
        }
    }
    Ok(())
}

/// A duration rounded like the client (`Math.round` for positive values); `TooLong` when a
/// single segment alone is over the limit.
fn rounded_duration(seconds: f64) -> Result<u64, WorkoutError> {
    if !seconds.is_finite() || seconds <= 0.0 {
        return Err(WorkoutError::BadDuration);
    }
    if seconds > 1.0e9 {
        return Err(WorkoutError::TooLong);
    }
    let rounded = (seconds + 0.5).floor();
    if rounded < 1.0 {
        return Err(WorkoutError::BadDuration);
    }
    if rounded > MAX_DURATION_S as f64 {
        return Err(WorkoutError::TooLong);
    }
    Ok(rounded as u64)
}

fn validate_blocks(blocks: &[Block]) -> Result<(), WorkoutError> {
    if blocks.is_empty() {
        return Err(WorkoutError::NoBlocks);
    }
    let mut segments: u64 = 0;
    let mut total_s: u64 = 0;
    for block in blocks {
        validate_block(block)?;
        let duration = rounded_duration(block.duration_s)?;
        let (count, block_total) = match block.kind {
            BlockKind::Intervals => {
                let repeat = u64::from(block.repeat.unwrap_or(0));
                if repeat == 0 {
                    return Err(WorkoutError::BadRepeat);
                }
                let off_s = block.off_s.unwrap_or(0.0);
                let (per_rep, recovery_s) = if off_s > 0.0 {
                    (2, rounded_duration(off_s)?)
                } else {
                    (1, 0)
                };
                let count = repeat.checked_mul(per_rep).ok_or(WorkoutError::TooManySegments)?;
                let rep_total = duration.checked_add(recovery_s).ok_or(WorkoutError::TooLong)?;
                let total = repeat.checked_mul(rep_total).ok_or(WorkoutError::TooLong)?;
                (count, total)
            }
            _ => (1, duration),
        };
        segments = segments
            .checked_add(count)
            .filter(|value| *value <= MAX_SEGMENTS)
            .ok_or(WorkoutError::TooManySegments)?;
        total_s = total_s
            .checked_add(block_total)
            .filter(|value| *value <= MAX_DURATION_S)
            .ok_or(WorkoutError::TooLong)?;
    }
    Ok(())
}

/// The canonical bike ZWO, byte for byte the format the client's `toZwo` writes.
pub fn to_zwo(workout: &Workout) -> String {
    let blocks = workout.blocks.iter().map(block_xml).collect::<Vec<_>>().join("\n    ");
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<workout_file>\n  <author>OpenRadlr</author>\n  <name>{}</name>\n  <description>{}</description>\n  <sportType>bike</sportType>\n  <workout>\n    {}\n  </workout>\n</workout_file>\n",
        escape_xml(&workout.name),
        escape_xml(&workout.description),
        blocks
    )
}

fn block_xml(block: &Block) -> String {
    let duration = format_number(block.duration_s);
    let hint = block
        .cadence
        .map_or_else(String::new, |cadence| format!(" Cadence=\"{cadence}\""));
    match block.kind {
        BlockKind::Intervals => {
            let rest = block
                .off_cadence
                .map_or_else(String::new, |cadence| format!(" CadenceResting=\"{cadence}\""));
            format!(
                "<IntervalsT Repeat=\"{}\" OnDuration=\"{}\" OffDuration=\"{}\" OnPower=\"{}\" OffPower=\"{}\"{}{}/>",
                block.repeat.unwrap_or(1),
                duration,
                format_number(block.off_s.unwrap_or(0.0)),
                format_number(block.from.unwrap_or(0.0)),
                format_number(block.to.unwrap_or(0.0)),
                hint,
                rest
            )
        }
        BlockKind::Steady => format!(
            "<SteadyState Duration=\"{}\" Power=\"{}\"{}/>",
            duration,
            format_number(block.from.unwrap_or(0.0)),
            hint
        ),
        BlockKind::FreeRide => format!("<FreeRide Duration=\"{duration}\"{hint}/>"),
        BlockKind::MaxEffort => format!("<MaxEffort Duration=\"{duration}\"{hint}/>"),
        BlockKind::Warmup | BlockKind::Cooldown | BlockKind::Ramp => {
            let tag = match block.kind {
                BlockKind::Warmup => "Warmup",
                BlockKind::Cooldown => "Cooldown",
                _ => "Ramp",
            };
            format!(
                "<{tag} Duration=\"{}\" PowerLow=\"{}\" PowerHigh=\"{}\"{}/>",
                duration,
                format_number(block.from.unwrap_or(0.0)),
                format_number(block.to.unwrap_or(0.0)),
                hint
            )
        }
    }
}

/// Parses the ZWO subset the client reads (Warmup, Cooldown, Ramp, SteadyState,
/// IntervalsT, FreeRide, MaxEffort), validating it against the same limits.
pub fn parse_zwo(xml: &str) -> Result<Workout, WorkoutError> {
    if !has_workout_file(xml) {
        return Err(WorkoutError::NotZwo);
    }
    let name = element_text(xml, "name")
        .map(|text| decode_entities(text.trim()))
        .filter(|text| !text.is_empty())
        .unwrap_or_else(|| "Workout".to_owned());
    let description = element_text(xml, "description")
        .map(|text| decode_entities(text.trim()))
        .unwrap_or_default();
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(WorkoutError::BadName);
    }
    if description.chars().count() > MAX_DESCRIPTION_CHARS {
        return Err(WorkoutError::BadDescription);
    }
    let body = workout_body(xml).ok_or(WorkoutError::NoSection)?;
    let blocks = parse_body(body)?;
    validate_blocks(&blocks)?;
    Ok(Workout {
        name,
        description,
        blocks,
    })
}

/// Parses and re-serialises a ZWO, so everything stored is canonical.
pub fn canonical_xml(xml: &str) -> Result<String, WorkoutError> {
    Ok(to_zwo(&parse_zwo(xml)?))
}

/// The editor block model as JSON, for API responses.
pub fn to_json(workout: &Workout) -> Value {
    let blocks = workout.blocks.iter().map(block_json).collect::<Vec<_>>();
    let mut object = Map::new();
    object.insert("name".into(), Value::String(workout.name.clone()));
    object.insert("description".into(), Value::String(workout.description.clone()));
    object.insert("blocks".into(), Value::Array(blocks));
    Value::Object(object)
}

fn json_number(value: f64) -> Option<serde_json::Number> {
    if value.fract() == 0.0 && (-9.0e15..=9.0e15).contains(&value) {
        Some(serde_json::Number::from(value as i64))
    } else {
        serde_json::Number::from_f64(value)
    }
}

fn block_json(block: &Block) -> Value {
    let mut object = Map::new();
    object.insert("kind".into(), Value::String(block.kind.name().into()));
    if let Some(value) = json_number(block.duration_s) {
        object.insert("durationS".into(), Value::Number(value));
    }
    match block.kind {
        BlockKind::Steady => {
            if let Some(from) = block.from.and_then(json_number) {
                object.insert("from".into(), Value::Number(from));
            }
        }
        BlockKind::Warmup | BlockKind::Cooldown | BlockKind::Ramp | BlockKind::Intervals => {
            if let Some(from) = block.from.and_then(json_number) {
                object.insert("from".into(), Value::Number(from));
            }
            if let Some(to) = block.to.and_then(json_number) {
                object.insert("to".into(), Value::Number(to));
            }
        }
        BlockKind::FreeRide | BlockKind::MaxEffort => {}
    }
    if block.kind == BlockKind::Intervals {
        if let Some(repeat) = block.repeat {
            object.insert("repeat".into(), Value::from(repeat));
        }
        if let Some(off_s) = block.off_s.and_then(json_number) {
            object.insert("offS".into(), Value::Number(off_s));
        }
    }
    if let Some(cadence) = block.cadence {
        object.insert("cadence".into(), Value::from(cadence));
    }
    if let Some(off_cadence) = block.off_cadence {
        object.insert("offCadence".into(), Value::from(off_cadence));
    }
    Value::Object(object)
}

// ---------------------------------------------------------------- JSON numbers ---

/// Formats like JavaScript's `Number#toString` over the accepted ranges: no trailing
/// `.0`, and exponent form below 1e-6.
fn format_number(value: f64) -> String {
    if value == 0.0 {
        return "0".into();
    }
    if value.abs() < 1.0e-6 {
        return format!("{value:e}");
    }
    format!("{value}")
}

fn escape_xml(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

fn decode_entities(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(index) = rest.find('&') {
        out.push_str(&rest[..index]);
        let tail = &rest[index..];
        let (entity, decoded) = if tail.starts_with("&lt;") {
            (4, '<')
        } else if tail.starts_with("&gt;") {
            (4, '>')
        } else if tail.starts_with("&amp;") {
            (5, '&')
        } else if tail.starts_with("&quot;") {
            (6, '"')
        } else if tail.starts_with("&apos;") {
            (6, '\'')
        } else {
            out.push('&');
            rest = &tail[1..];
            continue;
        };
        out.push(decoded);
        rest = &tail[entity..];
    }
    out.push_str(rest);
    out
}

// --------------------------------------------------------------- XML reading ---

fn find_ci(haystack: &str, needle: &str) -> Option<usize> {
    let hay = haystack.as_bytes();
    let needle = needle.as_bytes();
    if needle.is_empty() || needle.len() > hay.len() {
        return None;
    }
    (0..=hay.len() - needle.len()).find(|&index| hay[index..index + needle.len()].eq_ignore_ascii_case(needle))
}

fn has_workout_file(xml: &str) -> bool {
    find_ci(xml, "<workout_file").is_some_and(|index| {
        xml.as_bytes()
            .get(index + "<workout_file".len())
            .is_some_and(|byte| byte.is_ascii_whitespace() || *byte == b'>')
    })
}

fn element_text<'a>(xml: &'a str, tag: &str) -> Option<&'a str> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = find_ci(xml, &open)? + open.len();
    let end = start + find_ci(&xml[start..], &close)?;
    Some(&xml[start..end])
}

fn workout_body(xml: &str) -> Option<&str> {
    let start = find_ci(xml, "<workout>")? + "<workout>".len();
    let end = start + find_ci(&xml[start..], "</workout>")?;
    Some(&xml[start..end])
}

fn parse_body(body: &str) -> Result<Vec<Block>, WorkoutError> {
    let bytes = body.as_bytes();
    let mut blocks = Vec::new();
    let mut index = 0;
    while let Some(offset) = find_ci(&body[index..], "<") {
        let start = index + offset;
        let mut at = start + 1;
        if at >= bytes.len() {
            break;
        }
        if !(bytes[at].is_ascii_alphanumeric() || bytes[at] == b'_') {
            index = at;
            continue;
        }
        let name_start = at;
        while at < bytes.len() && (bytes[at].is_ascii_alphanumeric() || bytes[at] == b'_') {
            at += 1;
        }
        let tag = &body[name_start..at];
        let Some(end) = body[at..].find('>') else {
            break;
        };
        let end = at + end;
        let attributes = parse_attributes(&body[at..end]);
        if let Some(block) = block_from_xml(tag, &attributes)? {
            blocks.push(block);
        }
        index = end + 1;
    }
    Ok(blocks)
}

fn parse_attributes(text: &str) -> Vec<(String, String)> {
    let bytes = text.as_bytes();
    let mut attributes = Vec::new();
    let mut index = 0;
    while index < bytes.len() {
        while index < bytes.len() && (bytes[index].is_ascii_whitespace() || bytes[index] == b'/') {
            index += 1;
        }
        if index >= bytes.len() || !(bytes[index].is_ascii_alphabetic() || bytes[index] == b'_') {
            index += 1;
            continue;
        }
        let name_start = index;
        while index < bytes.len() && (bytes[index].is_ascii_alphanumeric() || matches!(bytes[index], b'_' | b'-')) {
            index += 1;
        }
        let name = text[name_start..index].to_ascii_lowercase();
        while index < bytes.len() && bytes[index].is_ascii_whitespace() {
            index += 1;
        }
        if bytes.get(index) != Some(&b'=') {
            continue;
        }
        index += 1;
        while index < bytes.len() && bytes[index].is_ascii_whitespace() {
            index += 1;
        }
        if bytes.get(index) != Some(&b'"') {
            continue;
        }
        index += 1;
        let value_start = index;
        while index < bytes.len() && bytes[index] != b'"' {
            index += 1;
        }
        let value = decode_entities(&text[value_start..index]);
        if index < bytes.len() {
            index += 1;
        }
        attributes.push((name, value));
    }
    attributes
}

fn attribute<'a>(attributes: &'a [(String, String)], name: &str) -> Option<&'a str> {
    attributes
        .iter()
        .rev()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.as_str())
}

fn parse_float(text: &str) -> Option<f64> {
    let text = text.trim();
    if text.starts_with('.') {
        format!("0{text}").parse::<f64>().ok()
    } else if text.starts_with("-.") || text.starts_with("+.") {
        format!("{}0{}", &text[..1], &text[1..]).parse::<f64>().ok()
    } else {
        text.parse::<f64>().ok()
    }
    .filter(|value| value.is_finite())
}

fn required_number(attributes: &[(String, String)], name: &str, error: WorkoutError) -> Result<f64, WorkoutError> {
    attribute(attributes, name).and_then(parse_float).ok_or(error)
}

fn optional_cadence(attributes: &[(String, String)], name: &str) -> Result<Option<u32>, WorkoutError> {
    let Some(raw) = attribute(attributes, name) else {
        return Ok(None);
    };
    let value = parse_float(raw).ok_or(WorkoutError::BadCadence)?;
    // Like the client, `Cadence="0"` means no hint.
    if value == 0.0 {
        return Ok(None);
    }
    if value.fract() != 0.0 || value < 1.0 || value > MAX_CADENCE as f64 {
        return Err(WorkoutError::BadCadence);
    }
    Ok(Some(value as u32))
}

fn block_from_xml(tag: &str, attributes: &[(String, String)]) -> Result<Option<Block>, WorkoutError> {
    let kind = match tag.to_ascii_lowercase().as_str() {
        "warmup" => BlockKind::Warmup,
        "cooldown" => BlockKind::Cooldown,
        "ramp" => BlockKind::Ramp,
        "steadystate" => BlockKind::Steady,
        "intervalst" => BlockKind::Intervals,
        "freeride" => BlockKind::FreeRide,
        "maxeffort" => BlockKind::MaxEffort,
        _ => return Ok(None),
    };
    let cadence = optional_cadence(attributes, "cadence")?;
    let duration_s = match kind {
        BlockKind::Intervals => required_number(attributes, "onduration", WorkoutError::BadDuration)?,
        _ => required_number(attributes, "duration", WorkoutError::BadDuration)?,
    };
    let mut block = Block {
        kind,
        duration_s,
        from: None,
        to: None,
        repeat: None,
        off_s: None,
        cadence,
        off_cadence: None,
    };
    match kind {
        BlockKind::Steady => {
            let power = required_number(attributes, "power", WorkoutError::BadPower)?;
            block.from = Some(power);
            block.to = Some(power);
        }
        BlockKind::Warmup | BlockKind::Cooldown | BlockKind::Ramp => {
            block.from = Some(required_number(attributes, "powerlow", WorkoutError::BadPower)?);
            block.to = Some(required_number(attributes, "powerhigh", WorkoutError::BadPower)?);
        }
        BlockKind::Intervals => {
            let repeat = match attribute(attributes, "repeat") {
                Some(raw) => parse_float(raw).ok_or(WorkoutError::BadRepeat)?,
                None => 1.0,
            };
            if repeat.fract() != 0.0 || repeat < 1.0 {
                return Err(WorkoutError::BadRepeat);
            }
            if repeat > MAX_SEGMENTS as f64 {
                return Err(WorkoutError::TooManySegments);
            }
            let off_s = match attribute(attributes, "offduration") {
                Some(raw) => parse_float(raw).ok_or(WorkoutError::BadDuration)?,
                None => 0.0,
            };
            let off_power = match attribute(attributes, "offpower") {
                Some(raw) => parse_float(raw).ok_or(WorkoutError::BadPower)?,
                None => 0.5,
            };
            block.from = Some(required_number(attributes, "onpower", WorkoutError::BadPower)?);
            block.to = Some(off_power);
            block.repeat = Some(repeat as u32);
            block.off_s = Some(off_s);
            block.off_cadence = optional_cadence(attributes, "cadenceresting")?;
        }
        BlockKind::FreeRide | BlockKind::MaxEffort => {}
    }
    validate_block(&block)?;
    Ok(Some(block))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const FIXTURE: &str = include_str!("../../../../client/test/fixtures/workouts.json");

    fn fixture() -> Value {
        serde_json::from_str(FIXTURE).unwrap()
    }

    #[test]
    fn the_shared_fixture_round_trips_and_serialises_like_the_client() {
        let fixture = fixture();
        for case in fixture["valid"].as_array().unwrap() {
            let name = case["name"].as_str().unwrap();
            let input = &case["input"];
            let expected = case["xml"].as_str().unwrap();
            let workout = from_json(input).unwrap_or_else(|error| panic!("{name}: {error:?}"));
            let xml = to_zwo(&workout);
            assert_eq!(xml, expected, "{name}");
            let parsed = parse_zwo(&xml).unwrap_or_else(|error| panic!("{name}: {error:?}"));
            assert_eq!(parsed, workout, "{name}");
            assert_eq!(canonical_xml(&xml).unwrap(), xml, "{name}");
            let blocks = to_json(&parse_zwo(&xml).unwrap())["blocks"].clone();
            assert_eq!(blocks, input["blocks"], "{name}");
        }
    }

    #[test]
    fn the_shared_fixture_rejects_the_same_invalid_blocks() {
        let fixture = fixture();
        for case in fixture["invalid"].as_array().unwrap() {
            let name = case["name"].as_str().unwrap();
            let error = from_json(&case["input"]).unwrap_err();
            assert_eq!(error.code(), case["code"].as_str().unwrap(), "{name}");
        }
    }

    #[test]
    fn the_shared_fixture_rejects_invalid_zwo() {
        let fixture = fixture();
        for case in fixture["invalidXml"].as_array().unwrap() {
            let name = case["name"].as_str().unwrap();
            let error = parse_zwo(case["xml"].as_str().unwrap()).unwrap_err();
            assert_eq!(error.code(), case["code"].as_str().unwrap(), "{name}");
        }
    }

    #[test]
    fn names_and_descriptions_have_character_limits() {
        let good =
            json!({"name": "x".repeat(MAX_NAME_CHARS), "blocks": [{"kind": "steady", "durationS": 60, "from": 1}]});
        assert!(from_json(&good).is_ok());
        let long_name =
            json!({"name": "x".repeat(MAX_NAME_CHARS + 1), "blocks": [{"kind": "steady", "durationS": 60, "from": 1}]});
        assert_eq!(from_json(&long_name).unwrap_err(), WorkoutError::BadName);
        let empty_name = json!({"name": "", "blocks": [{"kind": "steady", "durationS": 60, "from": 1}]});
        assert_eq!(from_json(&empty_name).unwrap_err(), WorkoutError::BadName);
        let long_description = json!({
            "name": "Long", "description": "x".repeat(MAX_DESCRIPTION_CHARS + 1),
            "blocks": [{"kind": "steady", "durationS": 60, "from": 1}]
        });
        assert_eq!(from_json(&long_description).unwrap_err(), WorkoutError::BadDescription);
    }

    #[test]
    fn cadence_must_be_a_whole_number_between_1_and_250() {
        for cadence in [0.0, 251.0, 95.5, -5.0] {
            let input = json!({
                "name": "Cadence", "blocks": [{"kind": "steady", "durationS": 60, "from": 1, "cadence": cadence}]
            });
            assert_eq!(from_json(&input).unwrap_err(), WorkoutError::BadCadence, "{cadence}");
        }
        let good = json!({
            "name": "Cadence", "blocks": [{"kind": "steady", "durationS": 60, "from": 1, "cadence": 250}]
        });
        assert!(from_json(&good).is_ok());
    }

    #[test]
    fn durations_round_like_the_client_and_must_still_be_positive() {
        let half = json!({"name": "Half", "blocks": [{"kind": "steady", "durationS": 0.5, "from": 1}]});
        assert_eq!(from_json(&half).unwrap().blocks[0].duration_s, 0.5);
        assert_eq!(
            to_zwo(&from_json(&half).unwrap()).matches("Duration=\"0.5\"").count(),
            1
        );
        let almost_zero = json!({"name": "Zero", "blocks": [{"kind": "steady", "durationS": 0.4, "from": 1}]});
        assert_eq!(from_json(&almost_zero).unwrap_err(), WorkoutError::BadDuration);
    }

    #[test]
    fn intervals_without_recovery_take_one_segment_each() {
        let input = json!({
            "name": "Ons", "blocks": [{
                "kind": "intervals", "repeat": 500, "durationS": 1, "from": 1, "offS": 0, "to": 0.5
            }]
        });
        let workout = from_json(&input).unwrap();
        assert!(to_zwo(&workout).contains("OffDuration=\"0\""));
        let too_many = json!({
            "name": "Ons", "blocks": [{
                "kind": "intervals", "repeat": 501, "durationS": 1, "from": 1, "offS": 0, "to": 0.5
            }]
        });
        assert_eq!(from_json(&too_many).unwrap_err(), WorkoutError::TooManySegments);
    }

    #[test]
    fn the_parser_accepts_case_insensitive_tags_and_skips_unknown_ones() {
        let xml = "<workout_file><NAME>Mixed &amp; Case</NAME><workout><Unknown Duration=\"10\"/><steadystate Duration=\"60\" Power=\"1\" CADENCE=\"0\"/></workout></workout_file>";
        let workout = parse_zwo(xml).unwrap();
        assert_eq!(workout.name, "Mixed & Case");
        assert_eq!(workout.blocks.len(), 1);
        assert_eq!(workout.blocks[0].cadence, None);
    }

    #[test]
    fn tiny_powers_use_the_javascript_exponent_form() {
        let input = json!({"name": "Tiny", "blocks": [{"kind": "steady", "durationS": 60, "from": 0.0000001}]});
        let workbook = from_json(&input).unwrap();
        assert!(to_zwo(&workbook).contains("Power=\"1e-7\""));
    }

    #[test]
    fn a_name_without_letters_or_missing_is_refused() {
        assert_eq!(from_json(&json!({"blocks": []})).unwrap_err(), WorkoutError::BadName);
        assert_eq!(
            from_json(&json!({"name": "X", "blocks": [{"kind": "steady", "durationS": 60}]})).unwrap_err(),
            WorkoutError::BadPower
        );
    }
}
