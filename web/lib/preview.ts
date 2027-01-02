// Что умеем показывать прямо в чате: HTML — в песочнице, презентации и документы — картинками страниц.
type Read = (path: string) => Promise<string>; // → data: URL

export function previewKind(path: string): "html" | "pages" | null {
  if (/\.html?$/i.test(path)) return "html";
  return /\.(pptx?|ppsx|odp|pdf|docx?|odt|rtf)$/i.test(path) ? "pages" : null;
}

const types: Record<string, string> = {
  css: "text/css", js: "text/javascript", mjs: "text/javascript", json: "application/json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  webp: "image/webp", gif: "image/gif", avif: "image/avif", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg",
};

// Соседний файл страницы: относительный путь от её папки. Адреса сайтов, data: и #якоря не трогаем.
function neighbour(base: string, ref: string): string | null {
  const r = ref.trim();
  if (!r || /^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(r)) return null;
  try {
    return decodeURIComponent(new URL(r, `file://${base.split("/").map(encodeURIComponent).join("/")}`).pathname);
  } catch { return null; }
}

// Хранилища в песочнице бросают исключение, а презентации часто помнят в них номер слайда: даём память на время показа.
const storage = `<script>for(const k of["localStorage","sessionStorage"])try{window[k]}catch{const m=new Map();Object.defineProperty(window,k,{value:{getItem:k=>m.has(String(k))?m.get(String(k)):null,setItem:(k,v)=>{m.set(String(k),String(v))},removeItem:k=>{m.delete(String(k))},clear:()=>m.clear(),key:i=>[...m.keys()][i]??null,get length(){return m.size}}})}</script>`;

// Страница одним куском для srcdoc: соседние картинки, стили и скрипты вклеены внутрь, потому что у песочницы нет доступа к файлам.
export async function standaloneHtml(path: string, html: string, read: Read): Promise<string> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const load = async (from: string, ref: string) => {
    const file = neighbour(from, ref);
    if (!file) return null;
    const data = await read(file).catch(() => null);
    return data && { file, base64: data.slice(data.indexOf(",") + 1) };
  };
  const text = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
  const dataUrl = async (from: string, ref: string) => {
    const f = await load(from, ref);
    return f && `data:${types[f.file.split(".").pop()!.toLowerCase()] ?? "application/octet-stream"};base64,${f.base64}`;
  };
  const css = async (from: string, body: string) => {
    for (const ref of new Set([...body.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]))) {
      const url = await dataUrl(from, ref);
      if (url) body = body.replaceAll(ref, url);
    }
    return body;
  };
  const all = <T extends Element>(sel: string) => [...doc.querySelectorAll<T>(sel)];

  await Promise.all([
    ...all("link[rel~=stylesheet][href]").map(async (el) => {
      const f = await load(path, el.getAttribute("href")!);
      if (!f) return;
      const style = doc.createElement("style");
      if (el.getAttribute("media")) style.media = el.getAttribute("media")!;
      style.textContent = await css(f.file, text(f.base64));
      el.replaceWith(style);
    }),
    ...all("style").map(async (el) => { el.textContent = await css(path, el.textContent ?? ""); }),
    ...all("[style*='url(']").map(async (el) => el.setAttribute("style", await css(path, el.getAttribute("style")!))),
    ...["src", "poster"].flatMap((attr) => all(`[${attr}]`).filter((el) => el.tagName !== "IFRAME").map(async (el) => {
      const url = await dataUrl(path, el.getAttribute(attr)!);
      if (url) { el.setAttribute(attr, url); el.removeAttribute("srcset"); }
    })),
  ]);
  for (const a of all<HTMLAnchorElement>("a[href^='http']")) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
  doc.querySelectorAll("base").forEach((b) => b.remove());
  // Без своего base якоря (#slide-2) считались бы от адреса OpenComma и уводили рамку на него.
  doc.head.insertAdjacentHTML("afterbegin", `<base href="about:srcdoc">${storage}`);
  return `${doc.doctype ? "<!DOCTYPE html>" : ""}${doc.documentElement.outerHTML}`;
}
