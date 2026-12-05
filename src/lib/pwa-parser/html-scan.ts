/**
 * Minimal single-pass HTML scanner for untrusted pages.
 *
 * The cursor only moves forward: every search either advances past what it
 * scanned or ends the scan, so the running time stays linear in the input size.
 * Do not replace this with backtracking regular expressions over whole documents.
 */
export interface HtmlScanResult {
  /** `<meta>` and `<link>` start tags in document order, attribute values undecoded. */
  tags: Array<{ name: "meta" | "link"; attrs: Record<string, string> }>;
  /** Content of the first closed `<title>` element. */
  title: string | null;
  /** Document text with markup, comments, scripts and styles replaced by spaces. */
  text: string;
}

// Elements whose content is not markup. The value tells whether it counts as text.
const RAW_TEXT_ELEMENTS = new Map<string, boolean>([
  ["script", false],
  ["style", false],
  ["title", true],
  ["textarea", true],
  ["iframe", false],
  ["noembed", false],
  ["noframes", false],
  ["xmp", true],
]);

function isSpace(char: string): boolean {
  return char === " " || char === "\n" || char === "\t" || char === "\r" || char === "\f";
}

function isAsciiLetter(char: string): boolean {
  return (char >= "a" && char <= "z") || (char >= "A" && char <= "Z");
}

function endsName(char: string): boolean {
  return isSpace(char) || char === "/" || char === ">";
}

/** Returns the index after the closing `>`, or -1 if the document ends inside the tag. */
function readAttributes(
  html: string,
  start: number,
  attrs: Record<string, string> | null,
): { end: number; selfClosing: boolean } {
  const length = html.length;
  let i = start;
  let selfClosing = false;

  while (i < length) {
    const char = html[i]!;
    if (char === ">") {
      return { end: i + 1, selfClosing };
    }
    if (isSpace(char)) {
      i += 1;
      continue;
    }
    if (char === "/") {
      selfClosing = true;
      i += 1;
      continue;
    }
    selfClosing = false;

    const nameStart = i;
    i += 1;
    while (i < length && !endsName(html[i]!) && html[i] !== "=") i += 1;
    const nameEnd = i;

    while (i < length && isSpace(html[i]!)) i += 1;
    let value = "";
    if (html[i] === "=") {
      i += 1;
      while (i < length && isSpace(html[i]!)) i += 1;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close === -1) break;
        if (attrs) value = html.slice(i + 1, close);
        i = close + 1;
      } else {
        const valueStart = i;
        while (i < length && !isSpace(html[i]!) && html[i] !== ">") i += 1;
        if (attrs) value = html.slice(valueStart, i);
      }
    }

    if (attrs) {
      const name = html.slice(nameStart, nameEnd).toLowerCase();
      attrs[name] ??= value;
    }
  }

  return { end: -1, selfClosing };
}

export function scanHtml(html: string): HtmlScanResult {
  const tags: HtmlScanResult["tags"] = [];
  const text: string[] = [];
  let title: string | null = null;
  const length = html.length;
  let textStart = 0;
  let searchFrom = 0;

  const flushText = (end: number) => {
    if (end > textStart) text.push(html.slice(textStart, end));
  };

  while (searchFrom < length) {
    const open = html.indexOf("<", searchFrom);
    if (open === -1) break;
    const next = html[open + 1] ?? "";
    const isEndTag = next === "/" && isAsciiLetter(html[open + 2] ?? "");
    let end: number;

    if (html.startsWith("<!--", open)) {
      // Searching from `open + 2` also accepts the short forms `<!-->` and `<!--->`.
      const close = html.indexOf("-->", open + 2);
      end = close === -1 ? -1 : close + 3;
    } else if (next === "!" || next === "?" || (next === "/" && !isEndTag)) {
      const close = html.indexOf(">", open + 2);
      end = close === -1 ? -1 : close + 1;
    } else if (isEndTag || isAsciiLetter(next)) {
      let i = open + (isEndTag ? 2 : 1);
      const nameStart = i;
      while (i < length && !endsName(html[i]!)) i += 1;
      const name = html.slice(nameStart, i).toLowerCase();
      const collect = !isEndTag && (name === "meta" || name === "link");
      const attrs: Record<string, string> | null = collect ? Object.create(null) : null;
      const tag = readAttributes(html, i, attrs);
      end = tag.end;

      if (end !== -1) {
        if (attrs) tags.push({ name: name as "meta" | "link", attrs });
        const isText = isEndTag || tag.selfClosing ? undefined : RAW_TEXT_ELEMENTS.get(name);
        if (isText !== undefined) {
          const closeTag = new RegExp(`</${name}(?=[\\s/>])`, "gi");
          closeTag.lastIndex = end;
          const match = closeTag.exec(html);
          flushText(open);
          text.push(" ");
          if (!match) {
            textStart = length;
            break;
          }
          const content = html.slice(end, match.index);
          if (name === "title" && title === null) title = content;
          if (isText) text.push(content);
          textStart = match.index;
          searchFrom = match.index;
          continue;
        }
      }
    } else {
      // A lone `<` is ordinary text.
      searchFrom = open + 1;
      continue;
    }

    flushText(open);
    text.push(" ");
    // Markup left open at the end of the document swallows the rest of it.
    textStart = end === -1 ? length : end;
    searchFrom = textStart;
  }

  flushText(length);
  return { tags, title, text: text.join("") };
}
