// Main Mandelbrot WebGL renderer implementation
import { fragmentShaderSource, vertexShaderSource } from "./shaders.js";
import {
  Config,
  MandelbrotRendererState,
  MouseButton,
  Point2D,
  QuadFloat,
  WebGLResources,
  ZoomState,
} from "./types.js";

// QuadFloat arithmetic functions for high-precision calculations

const createQuadFloat = (
  x0: number,
  x1: number = 0,
  x2: number = 0,
  x3: number = 0
): QuadFloat => ({
  x0,
  x1,
  x2,
  x3,
});

const quadFromNumber = (value: number): QuadFloat =>
  createQuadFloat(value, 0, 0, 0);

const quadToNumber = (quad: QuadFloat): number =>
  quad.x0 + quad.x1 + quad.x2 + quad.x3;

// Two-sum algorithm for error-free addition
const twoSum = (a: number, b: number): [number, number] => {
  const s = a + b;
  const v = s - a;
  const e = a - (s - v) + (b - v);
  return [s, e];
};

// QuadFloat addition
const quadAdd = (a: QuadFloat, b: QuadFloat): QuadFloat => {
  const [s0, t0] = twoSum(a.x0, b.x0);
  const [s1, t1] = twoSum(a.x1, b.x1);
  const [s2, t2] = twoSum(a.x2, b.x2);
  const [s3, t3] = twoSum(a.x3, b.x3);

  const [r1, u1] = twoSum(s1, t0);
  const [r2, u2] = twoSum(s2, t0 + t1);
  const [r3, u3] = twoSum(s3, t1 + t2);

  return createQuadFloat(s0, r1, r2, r3 + t2 + t3 + u1 + u2 + u3);
};

// QuadFloat subtraction
const quadSub = (a: QuadFloat, b: QuadFloat): QuadFloat => {
  return quadAdd(a, createQuadFloat(-b.x0, -b.x1, -b.x2, -b.x3));
};

// QuadFloat multiplication by scalar
const quadMulScalar = (quad: QuadFloat, scalar: number): QuadFloat => {
  return createQuadFloat(
    quad.x0 * scalar,
    quad.x1 * scalar,
    quad.x2 * scalar,
    quad.x3 * scalar
  );
};

// QuadFloat division by scalar
const quadDivScalar = (quad: QuadFloat, scalar: number): QuadFloat => {
  return quadMulScalar(quad, 1.0 / scalar);
};

// QuadFloat comparison (greater than)
const quadGt = (a: QuadFloat, b: QuadFloat): boolean => {
  return quadToNumber(a) > quadToNumber(b);
};

// QuadFloat comparison (less than)
const quadLt = (a: QuadFloat, b: QuadFloat): boolean => {
  return quadToNumber(a) < quadToNumber(b);
};

// Format QuadFloat for display with appropriate precision
const formatQuad = (quad: QuadFloat): string => {
  const value = quadToNumber(quad);
  if (Math.abs(value) < 1e-15) return "0";
  if (Math.abs(value) >= 1e15) return value.toExponential(6);
  if (Math.abs(value) >= 1000) return value.toFixed(0);
  if (Math.abs(value) >= 1) return value.toFixed(6);
  return value.toExponential(6);
};

// Utility functions for functional programming approach

const createPoint2D = (x: number, y: number): Point2D => ({ x, y });

const hexToRgb = (hex: string): [number, number, number] => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? [
        parseInt(result[1], 16),
        parseInt(result[2], 16),
        parseInt(result[3], 16),
      ]
    : [0, 0, 0];
};

const createZoomState = (
  center: Point2D,
  scale: QuadFloat,
  maxIterations: number,
  zoomLevel: number
): ZoomState => ({
  center,
  scale,
  maxIterations,
  zoomLevel,
});

// WebGL utility functions

const createShader = (
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader => {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Failed to create shader");

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const error = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compilation failed: ${error}`);
  }

  return shader;
};

const createProgram = (
  gl: WebGL2RenderingContext,
  vertexShader: WebGLShader,
  fragmentShader: WebGLShader
): WebGLProgram => {
  const program = gl.createProgram();
  if (!program) throw new Error("Failed to create program");

  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const error = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program linking failed: ${error}`);
  }

  return program;
};

const getUniformLocation = (
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  name: string
): WebGLUniformLocation => {
  const location = gl.getUniformLocation(program, name);
  if (!location) throw new Error(`Uniform location not found: ${name}`);
  return location;
};

const initializeWebGL = (
  canvas: HTMLCanvasElement,
  config: Config
): WebGLResources => {
  const gl = canvas.getContext("webgl2");
  if (!gl) throw new Error("WebGL2 not supported");

  // Create shaders
  const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const fragmentShader = createShader(
    gl,
    gl.FRAGMENT_SHADER,
    fragmentShaderSource
  );

  // Create program
  const program = createProgram(gl, vertexShader, fragmentShader);

  // Clean up shaders (they're now linked into the program)
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  // Create vertex buffer for full-screen quad
  const vertices = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);

  const vertexBuffer = gl.createBuffer();
  if (!vertexBuffer) throw new Error("Failed to create vertex buffer");

  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

  // Get uniform locations
  const uniforms = {
    resolution: getUniformLocation(gl, program, "u_resolution"),
    displayResolution: getUniformLocation(gl, program, "u_displayResolution"),
    center: getUniformLocation(gl, program, "u_center"),
    scale: getUniformLocation(gl, program, "u_scale"),
    maxIterations: getUniformLocation(gl, program, "u_maxIterations"),
    stopCount: getUniformLocation(gl, program, "u_stopCount"),
    colorStops: [] as WebGLUniformLocation[],
    stopPositions: [] as WebGLUniformLocation[],
  };

  // Get array uniform locations
  for (let i = 0; i < 6; i++) {
    uniforms.colorStops.push(
      getUniformLocation(gl, program, `u_colorStops[${i}]`)
    );
    uniforms.stopPositions.push(
      getUniformLocation(gl, program, `u_stopPositions[${i}]`)
    );
  }

  return { gl, program, vertexBuffer, uniforms };
};

// Core rendering functions

const updateUniforms = (
  webgl: WebGLResources,
  state: ZoomState,
  rendererState: MandelbrotRendererState,
  displayWidth: number,
  displayHeight: number
): void => {
  const { gl, uniforms } = webgl;
  const { config, selectedGradientIndex } = rendererState;

  // Use the actual render resolution (drawing buffer size)
  gl.uniform2f(
    uniforms.resolution,
    gl.drawingBufferWidth,
    gl.drawingBufferHeight
  );

  // Pass display resolution for correct aspect ratio calculation
  gl.uniform2f(uniforms.displayResolution, displayWidth, displayHeight);

  gl.uniform2f(uniforms.center, state.center.x, state.center.y);
  gl.uniform1f(uniforms.scale, quadToNumber(state.scale));
  gl.uniform1i(uniforms.maxIterations, state.maxIterations);

  // Set dynamic gradient uniforms
  const currentGradient = config.colorGradients[selectedGradientIndex];
  const stopCount = currentGradient.stops.length;

  gl.uniform1i(uniforms.stopCount, stopCount);

  // Set color stops and positions
  for (let i = 0; i < stopCount; i++) {
    const stop = currentGradient.stops[i];
    const [r, g, b] = hexToRgb(stop.color);

    gl.uniform3f(uniforms.colorStops[i], r / 255, g / 255, b / 255);
    gl.uniform1f(uniforms.stopPositions[i], stop.position);
  }
};

const render = (
  state: MandelbrotRendererState,
  displayWidth: number,
  displayHeight: number
): void => {
  const { webgl, currentState, config } = state;
  const { gl, program, vertexBuffer } = webgl;

  // Set viewport to match canvas size
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);

  // Clear canvas
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);

  // Use shader program
  gl.useProgram(program);

  // Update uniforms
  updateUniforms(webgl, currentState, state, displayWidth, displayHeight);

  // Set up vertex attributes
  const positionLocation = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(positionLocation);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

  // Draw full-screen quad
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
};

// Zoom management functions

const calculateMaxIterations = (config: Config, scale: number): number => {
  const baseIterations = config.originalMaxIt;
  const detailFactor = config.maxItScaleFactor;
  const safetyMargin = config.maxItSafetyMargin;
  const maxCap = config.maxItCap;

  // Logarithmic scaling based on zoom depth
  const zoomDepth = Math.log2(config.initialView.scale / scale);
  const adaptiveIterations = Math.floor(
    zoomDepth * detailFactor * safetyMargin
  );

  const totalIterations = Math.max(
    baseIterations,
    baseIterations + adaptiveIterations
  );

  // Apply cap to prevent performance issues
  return Math.min(totalIterations, maxCap);
};

const screenToComplex = (
  screenPos: Point2D,
  rendererState: MandelbrotRendererState,
  canvas: HTMLCanvasElement
): Point2D => {
  // Use display dimensions for consistent aspect ratio
  const displayWidth = window.innerWidth;
  const displayHeight = window.innerHeight;
  const displayAspectRatio = displayWidth / displayHeight;

  // Normalize screen position to [-1, 1] range
  const normalizedX =
    (screenPos.x / displayWidth - 0.5) * 2 * displayAspectRatio;
  const normalizedY = (1 - screenPos.y / displayHeight - 0.5) * 2;

  const state = rendererState.currentState;

  // Use QuadFloat arithmetic for high precision
  const halfScale = quadMulScalar(state.scale, 0.5);
  const deltaX = quadMulScalar(halfScale, normalizedX);
  const deltaY = quadMulScalar(halfScale, normalizedY);

  return createPoint2D(
    state.center.x + quadToNumber(deltaX),
    state.center.y + quadToNumber(deltaY)
  );
};

const zoomIn = (
  state: MandelbrotRendererState,
  clickPoint: Point2D
): MandelbrotRendererState => {
  const { config, currentState, zoomHistory } = state;
  const newZoomLevel = currentState.zoomLevel + 1;
  const newScale = quadMulScalar(currentState.scale, 0.5);
  const newMaxIterations = calculateMaxIterations(
    config,
    quadToNumber(newScale)
  );

  const newState = createZoomState(
    clickPoint,
    newScale,
    newMaxIterations,
    newZoomLevel
  );
  const newHistory = [...zoomHistory, currentState];

  return { ...state, currentState: newState, zoomHistory: newHistory };
};

const zoomOut = (state: MandelbrotRendererState): MandelbrotRendererState => {
  const { zoomHistory } = state;

  if (zoomHistory.length === 0) return state;

  const previousState = zoomHistory[zoomHistory.length - 1];
  const newHistory = zoomHistory.slice(0, -1);

  return { ...state, currentState: previousState, zoomHistory: newHistory };
};

// Event handling

const getMouseButton = (event: MouseEvent): MouseButton =>
  event.button === 0 ? "left" : "right";

const getMousePosition = (
  event: MouseEvent,
  canvas: HTMLCanvasElement
): Point2D => {
  const rect = canvas.getBoundingClientRect();
  return createPoint2D(event.clientX - rect.left, event.clientY - rect.top);
};

// Main Mandelbrot renderer class

export class MandelbrotRenderer {
  private state: MandelbrotRendererState;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, config: Config) {
    this.canvas = canvas;

    const webgl = initializeWebGL(canvas, config);
    const initialScale = quadFromNumber(config.initialView.scale);
    const initialState = createZoomState(
      createPoint2D(config.initialView.centerX, config.initialView.centerY),
      initialScale,
      calculateMaxIterations(config, config.initialView.scale),
      0
    );

    this.state = {
      config,
      webgl,
      currentState: initialState,
      zoomHistory: [],
      selectedGradientIndex: 0, // Default to first gradient
    };

    this.setupEventListeners();
    this.handleResize();
  }

  private setupEventListeners(): void {
    // Mouse click events
    this.canvas.addEventListener("mousedown", (event: MouseEvent) => {
      event.preventDefault();

      const button = getMouseButton(event);
      const screenPos = getMousePosition(event, this.canvas);

      if (button === "left") {
        const complexPos = screenToComplex(screenPos, this.state, this.canvas);
        this.state = zoomIn(this.state, complexPos);
      } else if (button === "right") {
        this.state = zoomOut(this.state);
      }

      this.render();
    });

    // Prevent context menu on right click
    this.canvas.addEventListener("contextmenu", (event: Event) => {
      event.preventDefault();
    });

    // Handle window resize
    window.addEventListener("resize", () => {
      this.handleResize();
    });
  }

  private handleResize(): void {
    // innerResolution is the displayed size
    const innerWidth = window.innerWidth;
    const innerHeight = window.innerHeight;
    const superResFactor = this.state.config.superResFactor || 1;
    // Set canvas drawing buffer size (actual render resolution)
    this.canvas.width = innerWidth * superResFactor;
    this.canvas.height = innerHeight * superResFactor;
    // Set CSS/display size to innerResolution
    this.canvas.style.width = `${innerWidth}px`;
    this.canvas.style.height = `${innerHeight}px`;
    this.render();
  }

  public render(): void {
    // Get current display dimensions
    const displayWidth = window.innerWidth;
    const displayHeight = window.innerHeight;

    // High-precision timing with nanosecond accuracy
    const startTime = performance.now();
    const startTimeNs = Math.round(startTime * 1_000_000); // Convert to nanoseconds

    render(this.state, displayWidth, displayHeight);

    const endTime = performance.now();
    const endTimeNs = Math.round(endTime * 1_000_000); // Convert to nanoseconds
    const renderDurationNs = endTimeNs - startTimeNs;
    const renderDurationMs = endTime - startTime;

    // Get actual render resolution
    const { gl } = this.state.webgl;
    const renderWidth = gl.drawingBufferWidth;
    const renderHeight = gl.drawingBufferHeight;
    const totalPixels = renderWidth * renderHeight;
    const superResFactor = this.state.config.superResFactor;

    // Log detailed render information
    console.log(
      `[RENDER] Duration: ${renderDurationNs}ns (${renderDurationMs.toFixed(
        3
      )}ms)`
    );
    console.log(
      `[RENDER] Resolution: ${renderWidth}x${renderHeight} (${totalPixels.toLocaleString()} pixels)`
    );
    console.log(
      `[RENDER] Display: ${displayWidth}x${displayHeight}, Super-Res: ${superResFactor}x`
    );
    console.log(
      `[RENDER] Scale: ${formatQuad(this.state.currentState.scale)}, Zoom: ${
        this.state.currentState.zoomLevel
      }`
    );
  }

  public getState(): Readonly<MandelbrotRendererState> {
    return this.state;
  }

  public setGradient(gradientIndex: number): void {
    if (
      gradientIndex >= 0 &&
      gradientIndex < this.state.config.colorGradients.length
    ) {
      this.state = { ...this.state, selectedGradientIndex: gradientIndex };
      this.render();
    }
  }

  public setSuperResFactor(factor: number): void {
    if (factor >= 1 && factor <= this.state.config.maxSuperResFactor) {
      // Update the config with the new superResFactor
      const updatedConfig = { ...this.state.config, superResFactor: factor };
      this.state = { ...this.state, config: updatedConfig };

      // Apply the new resolution immediately
      this.handleResize();
    }
  }

  public getSuperResFactor(): number {
    return this.state.config.superResFactor || 1;
  }
}

// Factory function for creating renderer
export const createMandelbrotRenderer = async (
  canvas: HTMLCanvasElement
): Promise<MandelbrotRenderer> => {
  const response = await fetch("./config.json");
  const config: Config = await response.json();
  return new MandelbrotRenderer(canvas, config);
};
