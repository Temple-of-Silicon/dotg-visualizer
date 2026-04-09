/// <reference types="vite/client" />

declare module 'qrcode-generator' {
  function qrcode(typeNumber: number, errorCorrectionLevel: string): {
    addData(data: string): void;
    make(): void;
    getModuleCount(): number;
    isDark(row: number, col: number): boolean;
  };
  export default qrcode;
}

declare module '*.glsl' {
  const value: string;
  export default value;
}

declare module '*.frag' {
  const value: string;
  export default value;
}

declare module '*.vert' {
  const value: string;
  export default value;
}
