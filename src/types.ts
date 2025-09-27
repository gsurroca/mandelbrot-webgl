// Type definitions for the Mandelbrot WebGL renderer

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

// QuadFloat for high-precision arithmetic (~106-bit precision)
export interface QuadFloat {
  readonly x0: number; // highest component
  readonly x1: number; // second highest
  readonly x2: number; // second lowest
  readonly x3: number; // lowest component
}

export interface ColorStop {
  readonly position: number;
  readonly color: string;
}

export interface ColorGradient {
  readonly stops: readonly ColorStop[];
}

export interface NamedColorGradient {
  readonly name: string;
  readonly stops: readonly ColorStop[];
}

export interface InitialView {
  readonly centerX: number;
  readonly centerY: number;
  readonly scale: number;
}

export interface Config {
  readonly originalMaxIt: number;
  readonly maxItScaleFactor: number;
  readonly maxItSafetyMargin: number;
  readonly maxItCap: number;
  readonly enableSSAA: boolean;
  readonly precisionMode: string;
  readonly colorGradients: readonly NamedColorGradient[];
  readonly initialView: InitialView;
  readonly superResFactor: number;
  readonly maxSuperResFactor: number;
}

export interface ZoomState {
  readonly center: Point2D;
  readonly scale: QuadFloat;
  readonly maxIterations: number;
  readonly zoomLevel: number;
}

export interface WebGLResources {
  readonly gl: WebGL2RenderingContext;
  readonly program: WebGLProgram;
  readonly vertexBuffer: WebGLBuffer;
  readonly uniforms: {
    readonly resolution: WebGLUniformLocation;
    readonly displayResolution: WebGLUniformLocation;
    readonly center: WebGLUniformLocation;
    readonly scale: WebGLUniformLocation;
    readonly maxIterations: WebGLUniformLocation;
    readonly stopCount: WebGLUniformLocation;
    readonly colorStops: WebGLUniformLocation[];
    readonly stopPositions: WebGLUniformLocation[];
  };
}

export interface MandelbrotRendererState {
  readonly config: Config;
  readonly webgl: WebGLResources;
  readonly currentState: ZoomState;
  readonly zoomHistory: readonly ZoomState[];
  readonly selectedGradientIndex: number;
}

export type MouseButton = "left" | "right";

export interface MouseEventData {
  readonly button: MouseButton;
  readonly position: Point2D;
}
