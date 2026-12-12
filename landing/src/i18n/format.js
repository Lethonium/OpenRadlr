/**
 * Splits "Open {app}, then go" into text and placeholder chunks so a component
 * can put markup (a link, <code>) where a {param} stands.
 * @returns {Array<{ text: string } | { param: string }>}
 */
export function chunks(template) {
  return template
    .split(/(\{\w+\})/)
    .filter((part) => part !== "")
    .map((part) => (/^\{\w+\}$/.test(part) ? { param: part.slice(1, -1) } : { text: part }));
}
