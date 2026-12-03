// 비석 뒤의 핏빛 물(SkSL). 화면 전체에 수면 하나가 서서히 오르고, 노드 구멍(holes)으로만 보인다.
// 무늬는 화면 좌표에서 계산해 구멍끼리 같은 물이 이어져 보인다. 좌표는 bg_master 디자인 px.
//  - 수면: 일렁이는 선. 오르는 동안(stir) 크게 출렁임
//  - 물속: 수면 아래 붉게 빛나는 띠, 일렁이는 빛 무늬(코스틱), 깊을수록 검붉게
//  - 구멍: 유리 테두리, 왼쪽 위 반사, 수면이 구멍 위를 지나갈 때 테가 한 번 빛남
// uniform: holes[i] = (x, y, 반지름, 마지막이면 1), surface(수면 높이), time(초), stir(0~1), alpha
export const LIQUID_SKSL = `
uniform float4 holes[10];
uniform float surface;
uniform float time;
uniform float stir;
uniform float alpha;

float hash(float2 p) {
  return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
}

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  float2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + float2(1.0, 0.0)), u.x),
             mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), u.x), u.y);
}

// 수면 높이(px). 큰 너울 + 잔물결
float surfaceAt(float x, float t) {
  float amp = 3.4 + 4.6 * stir;
  float s = sin(x * 0.21 + t * 2.3) * 0.45 + sin(x * 0.12 - t * 1.6 + 1.3) * 0.35
          + sin(x * 0.39 + t * 3.6) * 0.12 + (noise(float2(x * 0.15, t * 0.9)) - 0.5) * 0.5;
  float bob = sin(t * 1.1) * (2.2 + 4.0 * stir) + sin(t * 0.55 + 2.0) * 1.8;
  return surface + amp * s + bob;
}

// 물속 빛 무늬: 휘어진 잡음의 능선이 가는 빛줄기가 됨
float caustic(float2 p, float t) {
  float2 q = p * 0.055;
  q += 0.9 * float2(noise(q * 0.8 + float2(t * 0.15, 0.0)), noise(q * 0.8 + float2(3.1, -t * 0.12)));
  float a = 1.0 - abs(noise(q * 1.6 + float2(t * 0.35, -t * 0.25)) * 2.0 - 1.0);
  float b = 1.0 - abs(noise(q * 2.7 + float2(-t * 0.30, t * 0.40) + 7.0) * 2.0 - 1.0);
  return pow(a, 3.0) * 0.55 + pow(b, 4.0) * 0.35;
}

float3 water(float2 p, float d, float t) {
  // d: 수면에서 아래로의 깊이(px)
  float deep = (1.0 - exp(-d / 200.0)) * 0.8;
  float3 col = mix(float3(0.21, 0.0, 0.018), float3(0.065, 0.0, 0.008), deep);
  col += float3(0.15, 0.0, 0.014) * exp(-d / 8.0);
  float lightFall = 0.3 + 0.7 * exp(-d / 90.0);
  // 물결에 굴절돼 흔들리는 좌표
  float2 wp = p + 5.0 * float2(noise(p * 0.07 + float2(t * 0.9, 0.0)) - 0.5, noise(p * 0.07 + float2(0.0, t * 0.8) + 5.0) - 0.5);
  float c = caustic(wp, t * 1.4);
  col += float3(0.26, 0.0, 0.028) * c * lightFall;
  // 수면 그림자가 만든 어두운 물결 띠가 가로로 흘러감
  float rib = noise(float2(wp.x * 0.05 + t * 0.35, wp.y * 0.16 + sin(wp.x * 0.06 + t * 0.9) * 1.3));
  col *= 1.0 - 0.65 * smoothstep(0.50, 0.72, rib) * lightFall;
  // 아래로 흐르는 옅은 빛기둥
  float shaft = noise(float2(p.x * 0.05 - p.y * 0.012 + t * 0.12, t * 0.10));
  col += float3(0.12, 0.0, 0.012) * smoothstep(0.55, 0.9, shaft) * lightFall;
  // 수면을 밑에서 본 면: 가로로 길게 깨진 빛 조각이 일렁임
  float2 sp = float2(p.x * 0.085 + t * 0.55, p.y * 0.30 - t * 0.35);
  sp += 0.8 * float2(noise(sp * 0.5 + t * 0.2), noise(sp * 0.5 - t * 0.25 + 9.0));
  float glint = smoothstep(0.70, 0.86, noise(sp)) * (0.6 + 0.4 * noise(sp * 2.3 + t));
  col += float3(0.48, 0.08, 0.10) * glint * exp(-d / 14.0) * smoothstep(0.0, 6.0, d) * 0.48;

  return col;
}

half4 main(float2 p) {
  // 가장 가까운 구멍
  float4 hole = float4(0.0);
  float best = 1e9;
  for (int i = 0; i < 10; i++) {
    float4 h = holes[i];
    if (h.z > 0.0) {
      float dist = length(p - h.xy) - h.z;
      if (dist < best) { best = dist; hole = h; }
    }
  }
  if (best > 0.5 || alpha <= 0.0) return half4(0.0);

  float t = time;
  float r = length(p - hole.xy) / hole.z;   // 구멍 안에서 0(가운데)~1(테)
  float inside = 1.0 - smoothstep(-2.2, 0.4, best); // 가장자리를 부드럽게
  float2 lp = (p - hole.xy) / hole.z;

  float sy = surfaceAt(p.x, t);
  float d = p.y - sy;
  // 물 위: 수면 모양을 따라 붉은 기운이 옅게 번져 위 구멍까지 아주 옅은 물결로 비침
  float above = max(-d, 0.0);
  float haze = exp(-above / 18.0);
  // 수면 바로 위는 물빛 그대로 이어지다가 위로 갈수록 검붉은 기운으로 바뀜
  float3 air = mix(float3(0.22, 0.02, 0.035), water(p, 0.0, t), exp(-above / 2.5));
  float wet = smoothstep(-2.0, 2.0, d); // 경계를 넓게 풀어 물과 위 기운이 스며들듯 이어짐
  float3 col = mix(air, water(p, max(d, 0.0), t), wet);

  // 비석 색과 어울리게 채도를 조금 낮추고 흙빛을 섞음
  float lum = dot(col, float3(0.5, 0.35, 0.15));
  col = mix(col, lum * float3(1.25, 0.62, 0.50), 0.22);
  // 돌에 판 구멍처럼: 위쪽 가장자리는 그늘, 아래쪽 가장자리는 따뜻한 빛
  float rim = smoothstep(0.55, 1.0, r);
  col *= 1.0 - 0.45 * rim * smoothstep(0.1, -0.9, lp.y);
  col += float3(0.30, 0.15, 0.09) * rim * smoothstep(0.2, 0.95, lp.y) * 0.45 * wet;
  // 물결을 따라 움직이는 옅은 따뜻한 윤기
  float sheen = smoothstep(0.62, 0.9, noise(float2(p.x * 0.09 - t * 0.25, p.y * 0.05 + t * 0.15)));
  col += float3(0.42, 0.22, 0.16) * sheen * (1.0 - smoothstep(0.0, 60.0, max(d, 0.0))) * 0.22 * wet;
  float a = mix(haze * 0.45, 0.62, wet);

  a *= inside * alpha;
  return half4(half3(clamp(col, 0.0, 1.0) * a), a);
}
`;
