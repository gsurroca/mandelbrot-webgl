// WebGL shader code for optimized Mandelbrot set rendering

export const vertexShaderSource = `#version 300 es
in vec2 a_position;
out vec2 v_texCoord;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord = (a_position + 1.0) * 0.5;
}
`;

export const fragmentShaderSource = `#version 300 es
#extension GL_ARB_gpu_shader_fp64 : enable

#ifdef GL_ARB_gpu_shader_fp64
precision highp double;
precision highp float;
#else
precision highp float;
#endif

in vec2 v_texCoord;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform vec2 u_displayResolution;
uniform vec2 u_center;
uniform float u_scale;
uniform int u_maxIterations;
uniform int u_stopCount;
uniform vec3 u_colorStops[6];
uniform float u_stopPositions[6];
uniform bool u_enableSSAA;

// Enhanced double precision structure for better zoom depth
struct DoubleFloat {
  float high;
  float low;
};

// Create DoubleFloat from single float
DoubleFloat df_from_float(float a) {
  return DoubleFloat(a, 0.0);
}

// Two-sum algorithm for error-free addition
void df_two_sum(float a, float b, out float s, out float e) {
  s = a + b;
  float v = s - a;
  e = (a - (s - v)) + (b - v);
}

// Add two DoubleFloat numbers
DoubleFloat df_add(DoubleFloat a, DoubleFloat b) {
  float s, e;
  df_two_sum(a.high, b.high, s, e);
  e += a.low + b.low;
  df_two_sum(s, e, s, e);
  return DoubleFloat(s, e);
}

// Subtract two DoubleFloat numbers
DoubleFloat df_sub(DoubleFloat a, DoubleFloat b) {
  return df_add(a, DoubleFloat(-b.high, -b.low));
}

// Multiply DoubleFloat by a single float
DoubleFloat df_mul_float(DoubleFloat a, float b) {
  float p = a.high * b;
  float e = a.low * b;
  df_two_sum(p, e, p, e);
  return DoubleFloat(p, e);
}

// Multiply two DoubleFloat numbers
DoubleFloat df_mul(DoubleFloat a, DoubleFloat b) {
  float p = a.high * b.high;
  float e = a.high * b.low + a.low * b.high + a.low * b.low;
  df_two_sum(p, e, p, e);
  return DoubleFloat(p, e);
}

// Square a DoubleFloat
DoubleFloat df_sqr(DoubleFloat a) {
  return df_mul(a, a);
}

// Convert DoubleFloat to regular float
float df_to_float(DoubleFloat a) {
  return a.high + a.low;
}

// Compare DoubleFloat with float threshold
bool df_gt(DoubleFloat a, float threshold) {
  return df_to_float(a) > threshold;
}

// Dynamic color interpolation for flexible gradient stops
vec3 getColor(float t) {
  // Clamp t to [0, 1] range
  t = clamp(t, 0.0, 1.0);
  
  // Handle single stop case
  if (u_stopCount <= 1) {
    return u_colorStops[0];
  }
  
  // Find the two stops to interpolate between
  for (int i = 0; i < u_stopCount - 1; i++) {
    if (t <= u_stopPositions[i + 1]) {
      float localT = (t - u_stopPositions[i]) / 
                     (u_stopPositions[i + 1] - u_stopPositions[i]);
      return mix(u_colorStops[i], u_colorStops[i + 1], clamp(localT, 0.0, 1.0));
    }
  }
  
  // If we reach here, use the last color
  return u_colorStops[u_stopCount - 1];
}

// Enhanced precision Mandelbrot computation
int mandelbrot_precise(DoubleFloat cx, DoubleFloat cy) {
  // Initialize z = 0 + 0i in enhanced precision
  DoubleFloat zx = df_from_float(0.0);
  DoubleFloat zy = df_from_float(0.0);
  
  for (int i = 0; i < u_maxIterations; i++) {
    // Calculate |z|² = zx² + zy²
    DoubleFloat zx_sq = df_sqr(zx);
    DoubleFloat zy_sq = df_sqr(zy);
    DoubleFloat z_magnitude_sq = df_add(zx_sq, zy_sq);
    
    // Check for divergence: |z|² > 4
    if (df_gt(z_magnitude_sq, 4.0)) {
      // Smooth coloring using escape time algorithm
      float mag_sq = df_to_float(z_magnitude_sq);
      float smoothIter = float(i) + 1.0 - log(log(mag_sq) / log(2.0)) / log(2.0);
      return int(smoothIter);
    }
    
    // z = z² + c: (zx + zy*i)² + (cx + cy*i)
    // = (zx² - zy²) + (2*zx*zy)*i + cx + cy*i
    // = (zx² - zy² + cx) + (2*zx*zy + cy)*i
    
    DoubleFloat new_zx = df_add(df_sub(zx_sq, zy_sq), cx);
    DoubleFloat new_zy = df_add(df_mul_float(df_mul(zx, zy), 2.0), cy);
    
    zx = new_zx;
    zy = new_zy;
  }
  
  return u_maxIterations;
}

// Standard precision Mandelbrot for initial optimization checks
int mandelbrot_fast(vec2 c) {
  // Cardioid optimization: check if point is in main cardioid
  float x = c.x;
  float y = c.y;
  float q = (x - 0.25) * (x - 0.25) + y * y;
  if (q * (q + (x - 0.25)) < 0.25 * y * y) {
    return u_maxIterations; // Point is in cardioid, won't diverge
  }
  
  // Main bulb optimization: check if point is in main bulb
  if ((x + 1.0) * (x + 1.0) + y * y < 0.0625) {
    return u_maxIterations; // Point is in main bulb, won't diverge
  }
  
  return -1; // Not in known convergent regions, needs full computation
}

// Main Mandelbrot function with enhanced precision as default
int mandelbrot(vec2 c_approx, DoubleFloat cx, DoubleFloat cy) {
  // First, try fast optimization checks with standard precision
  int fast_result = mandelbrot_fast(c_approx);
  if (fast_result != -1) {
    return fast_result; // Point is in known convergent region
  }
  
  // Use enhanced precision computation for maximum accuracy
  return mandelbrot_precise(cx, cy);
}

// Enhanced precision coordinate calculation for maximum zoom depth
void getComplexPos_precise(vec2 screenCoord, out DoubleFloat cx, out DoubleFloat cy) {
  // Calculate normalized screen position
  vec2 screenPos = (screenCoord / u_resolution - 0.5) * 2.0;
  screenPos.x *= u_displayResolution.x / u_displayResolution.y;
  
  // Convert to enhanced precision
  DoubleFloat centerX = df_from_float(u_center.x);
  DoubleFloat centerY = df_from_float(u_center.y);
  DoubleFloat scale = df_from_float(u_scale);
  DoubleFloat half_scale = df_mul_float(scale, 0.5);
  
  // Calculate delta with enhanced precision
  DoubleFloat deltaX = df_mul_float(half_scale, screenPos.x);
  DoubleFloat deltaY = df_mul_float(half_scale, screenPos.y);
  
  // Final complex position: center + delta
  cx = df_add(centerX, deltaX);
  cy = df_add(centerY, deltaY);
}

// Legacy function for approximate calculations
vec2 getComplexPos(vec2 screenCoord) {
  DoubleFloat cx, cy;
  getComplexPos_precise(screenCoord, cx, cy);
  return vec2(df_to_float(cx), df_to_float(cy));
}

void main() {
  if (u_enableSSAA) {
    // 4x Supersampling Anti-Aliasing with enhanced precision for ultimate quality
    vec3 finalColor = vec3(0.0);
    
    // Sample 4 sub-pixels per pixel
    for (int dx = 0; dx < 2; dx++) {
      for (int dy = 0; dy < 2; dy++) {
        vec2 subPixelOffset = vec2(float(dx) - 0.5, float(dy) - 0.5) * 0.5;
        vec2 sampleCoord = gl_FragCoord.xy + subPixelOffset;
        
        // Calculate complex position with enhanced precision
        DoubleFloat cx, cy;
        getComplexPos_precise(sampleCoord, cx, cy);
        vec2 complexPos_approx = vec2(df_to_float(cx), df_to_float(cy));
        
        // Compute Mandelbrot iterations with enhanced precision
        int iterations = mandelbrot(complexPos_approx, cx, cy);
        
        // Get color for this sample
        if (iterations >= u_maxIterations) {
          finalColor += vec3(0.0, 0.0, 0.0);
        } else {
          float t = float(iterations) / float(u_maxIterations);
          finalColor += getColor(t);
        }
      }
    }
    
    // Average the 4 samples for smooth anti-aliasing
    fragColor = vec4(finalColor * 0.25, 1.0);
  } else {
    // Single-sample rendering with enhanced precision for maximum zoom depth
    DoubleFloat cx, cy;
    getComplexPos_precise(gl_FragCoord.xy, cx, cy);
    vec2 complexPos_approx = vec2(df_to_float(cx), df_to_float(cy));
    
    // Compute Mandelbrot iterations with enhanced precision
    int iterations = mandelbrot(complexPos_approx, cx, cy);
    
    // Color based on iteration count
    if (iterations >= u_maxIterations) {
      fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    } else {
      float t = float(iterations) / float(u_maxIterations);
      vec3 color = getColor(t);
      fragColor = vec4(color, 1.0);
    }
  }
}
`;
