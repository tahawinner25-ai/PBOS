// web-txt2img runs Stable Diffusion in the browser with WebGPU. These are the only parts PBOS uses; the component casts
// to this shape so a change in the library's own types cannot break the build.
declare module 'web-txt2img' {
  export const Txt2ImgWorkerClient: { createDefault(): unknown };
}
