// Main application initialization and UI management
import type { MandelbrotRenderer } from "./mandelbrot.js";
import { createMandelbrotRenderer } from "./mandelbrot.js";

export class MandelbrotApp {
  private renderer: MandelbrotRenderer | null = null;
  private renderTimes: number[] = [];
  private readonly maxRenderSamples = 30;

  async initialize(): Promise<void> {
    try {
      const canvas = this.getCanvas();
      this.renderer = await createMandelbrotRenderer(canvas);

      this.hideLoadingScreen();
      this.setupGradientSelector();
      this.setupSuperResSlider();
      this.setupEventListeners();
      this.setupRenderTracking();

      this.renderer.render();
      this.logInitialization();
    } catch (error) {
      this.handleError(error);
    }
  }

  private getCanvas(): HTMLCanvasElement {
    const canvas = document.getElementById("canvas") as HTMLCanvasElement;
    if (!canvas) {
      throw new Error("Canvas element not found");
    }
    return canvas;
  }

  private hideLoadingScreen(): void {
    document.getElementById("loading")?.classList.add("hidden");
  }

  private setupGradientSelector(): void {
    if (!this.renderer) return;

    const selector = document.getElementById(
      "gradientSelector"
    ) as HTMLSelectElement;
    if (!selector) return;

    selector.style.pointerEvents = "auto";

    const config = this.renderer.getState().config;
    config.colorGradients.forEach((gradient, index) => {
      const option = document.createElement("option");
      option.value = index.toString();
      option.textContent = gradient.name;
      option.style.background = this.createGradientPreview(gradient.stops);
      selector.appendChild(option);
    });

    selector.addEventListener("change", (event) => {
      const target = event.target as HTMLSelectElement;
      const selectedIndex = parseInt(target.value);
      this.renderer?.setGradient(selectedIndex);
    });
  }

  private createGradientPreview(
    stops: ReadonlyArray<{ position: number; color: string }>
  ): string {
    const gradientStops = stops
      .map((stop) => `${stop.color} ${stop.position * 100}%`)
      .join(", ");
    return `linear-gradient(to right, ${gradientStops})`;
  }

  private setupSuperResSlider(): void {
    if (!this.renderer) return;

    const slider = document.getElementById(
      "superResSlider"
    ) as HTMLInputElement;
    const value = document.getElementById("superResValue") as HTMLSpanElement;

    if (!slider || !value) return;

    const config = this.renderer.getState().config;
    const initialSuperRes = this.renderer.getSuperResFactor();

    slider.max = config.maxSuperResFactor.toString();
    slider.value = initialSuperRes.toString();
    value.textContent = initialSuperRes.toString();

    slider.addEventListener("input", (event) => {
      const target = event.target as HTMLInputElement;
      const newValue = parseInt(target.value);
      value.textContent = newValue.toString();
      this.renderer?.setSuperResFactor(newValue);

      const factorElement = document.getElementById("superResFactor");
      if (factorElement) {
        factorElement.textContent = newValue.toString();
      }
    });
  }

  private setupEventListeners(): void {
    document.addEventListener("keydown", this.handleKeydown.bind(this));
  }

  private handleKeydown(event: KeyboardEvent): void {
    switch (event.key.toLowerCase()) {
      case "r":
        location.reload();
        break;
      case "h":
        this.toggleInfoPanel();
        break;
    }
  }

  private toggleInfoPanel(): void {
    const info = document.getElementById("info");
    if (info) {
      info.style.display = info.style.display === "none" ? "block" : "none";
    }
  }

  private setupRenderTracking(): void {
    if (!this.renderer) return;

    const originalRender = this.renderer.render.bind(this.renderer);
    this.renderer.render = () => {
      const startTime = performance.now();
      originalRender();
      const endTime = performance.now();

      const renderTime = endTime - startTime;
      this.renderTimes.push(renderTime);
      if (this.renderTimes.length > this.maxRenderSamples) {
        this.renderTimes.shift();
      }

      this.updateStats();
    };

    this.updateStats();
  }

  private updateStats(): void {
    if (!this.renderer) return;

    const state = this.renderer.getState();
    const currentState = state.currentState;

    this.updateElement("zoomLevel", currentState.zoomLevel.toString());
    this.updateElement("maxIterations", currentState.maxIterations.toString());
    this.updateElement("scale", this.formatScale(currentState.scale));

    if (this.renderTimes.length > 0) {
      const avgTime =
        this.renderTimes.reduce((sum, time) => sum + time, 0) /
        this.renderTimes.length;
      this.updateElement("renderTime", avgTime.toFixed(1));
    }
  }

  private updateElement(id: string, text: string): void {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = text;
    }
  }

  private formatScale(scale: {
    x0: number;
    x1: number;
    x2: number;
    x3: number;
  }): string {
    const scaleValue = scale.x0 + scale.x1 + scale.x2 + scale.x3;

    if (Math.abs(scaleValue) < 1e-15) return "0";
    if (Math.abs(scaleValue) >= 1e15) return scaleValue.toExponential(6);
    if (Math.abs(scaleValue) >= 1000) return scaleValue.toFixed(0);
    if (Math.abs(scaleValue) >= 1) return scaleValue.toFixed(6);
    return scaleValue.toExponential(6);
  }

  private logInitialization(): void {
    console.log("Mandelbrot Explorer initialized successfully!");
    console.log("Controls:");
    console.log("- Left click: Zoom in");
    console.log("- Right click: Zoom out");
    console.log("- R key: Reset view");
    console.log("- H key: Toggle help display");
  }

  private handleError(error: unknown): void {
    console.error("Failed to initialize Mandelbrot Explorer:", error);
    const loading = document.getElementById("loading");
    if (loading) {
      loading.innerHTML = `
        <div class="error-message">
          <h2>Error Loading Mandelbrot Explorer</h2>
          <p>${error instanceof Error ? error.message : "Unknown error"}</p>
          <p>Please ensure you're running this from a web server (not file://) and that your browser supports WebGL2.</p>
        </div>
      `;
    }
  }
}
