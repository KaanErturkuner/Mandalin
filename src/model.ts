export interface PickedFile {
  id: string;
  /** Name shown in the UI and used for the output stem. */
  name: string;
  uri: string;
  mimeType: string | null;
  size: number | null;
  format: string;
  width?: number;
  height?: number;
  exif?: Record<string, unknown> | null;
}

export interface OutputFile {
  uri: string;
  name: string;
  mime: string;
  size: number | null;
}

export interface BatchOutputs {
  outputs: OutputFile[];
  errors: string[];
}
