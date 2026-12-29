/// <reference types="vite/client" />

// The vendored opus-encdec files are plain JavaScript with no types of their own.
declare module '*/opus/oggOpusEncoder.js' {
  export const OggOpusEncoder: any;
}
declare module '*/opus/libopus-encoder.js';
