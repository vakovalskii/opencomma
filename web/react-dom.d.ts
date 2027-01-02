// The types package conflicts with the React type version pinned here; only createPortal is used.
declare module "react-dom" {
  export function createPortal(children: import("react").ReactNode, container: Element): import("react").ReactPortal;
}
