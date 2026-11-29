// Browser APIs OpenCut uses that TypeScript's bundled DOM typings (in this project's version) do not include yet.
interface EyeDropperOpenOptions {
	signal?: AbortSignal;
}
interface EyeDropperResult {
	sRGBHex: string;
}
interface EyeDropperInstance {
	open(options?: EyeDropperOpenOptions): Promise<EyeDropperResult>;
}
declare var EyeDropper: { new (): EyeDropperInstance } | undefined;
