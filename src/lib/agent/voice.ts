/** Turns a reply into something pleasant to hear: no bullets, links or page paths spelled out. Pure, so it is tested. */
export function speakable(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/(^|\s)\/([a-z][a-z-]*)(\/[a-z-]+)*/gi, (_m, space: string, page: string) => `${space}the ${page} page`)
    .replace(/^\s*[•*-]\s+/gm, '')
    .replace(/[*_`#]+/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1500);
}
