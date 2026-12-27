shader_type spatial;
render_mode unshaded, cull_front, depth_draw_never, fog_disabled;

varying vec3 direction;
void vertex() {
    direction = VERTEX;
    // Ignore camera translation so the sky follows the viewer.
    POSITION = PROJECTION_MATRIX * vec4(mat3(VIEW_MATRIX) * VERTEX, 1.0);
}

// Sky colours are in the Compatibility renderer's display space.
vec3 starlight(vec3 ray) {
    // Stereographic projection keeps the stars round at the zenith.
    vec2 grid = ray.xz * (42.0 / (1.0 + max(0.0, ray.y)));
    vec3 seed = fract(floor(grid).xyx * vec3(0.1031, 0.11369, 0.13787));
    seed += dot(seed, seed.yzx + 19.19);
    vec3 rnd = fract((seed.xxy + seed.yzz) * seed.zyx);
    vec2 p = abs(fract(grid) - 0.23 - 0.54 * rnd.xy);
    float rare = smoothstep(0.937, 1.0, rnd.z);
    float d = length(p);
    float star = 1.0 - smoothstep(0.006, 0.032 + 0.038 * rnd.z, d);
    float spike = 1.0 - smoothstep(0.0, 1.0, min(p.x, p.y) * 31.0 + d * 4.6);
    star += rare * (spike + 0.26 * (1.0 - smoothstep(0.0, 0.21, d)));
    vec3 tint = mix(vec3(0.76, 0.82, 1.0), vec3(1.0, 0.85, 0.55), rnd.x);
    return tint * star * rnd.z * smoothstep(0.014, 0.25, ray.y);
}

vec3 cloud_bands(vec2 p, float radius) {
    // Bend the latitudes around the sphere towards the viewer.
    vec3 n = vec3(p, sqrt(max(0.0, 1.0 - radius * radius)));
    float latitude = n.y + 0.24 * n.z;
    float stripe = latitude + sin(10.0 * p.x + 4.0 * latitude) * 0.015
        + sin(22.0 * p.x - 17.0 * latitude) * 0.006;
    float bands = 0.62 * sin(stripe * 17.0) + 0.22 * sin(stripe * 44.0)
        + 0.16 * sin(stripe * 80.0);
    float sun = dot(n, vec3(-0.52, 0.71, 0.47));
    vec3 peach = mix(vec3(0.96, 0.44, 0.40), vec3(1.0, 0.86, 0.53),
        smoothstep(-0.7, 0.8, sun + bands * 0.37));
    peach += vec3(0.08, 0.08, 0.14) * smoothstep(0.24, 0.76, bands);
    peach += vec3(0.02, 0.09, 0.22) * smoothstep(0.2, 0.84, sun);
    peach = mix(vec3(0.72, 0.33, 0.58), peach, smoothstep(-0.80, -0.08, sun));
    return mix(peach, vec3(1.0, 0.94, 0.71), 0.92 * smoothstep(0.92, 1.0, radius));
}

void fragment() {
    vec3 ray = normalize(direction);
    vec3 dusk = mix(vec3(1.0, 0.68, 0.67), vec3(0.69, 0.45, 0.86),
        smoothstep(0.0, 0.22, ray.y));
    dusk = mix(dusk, vec3(0.32, 0.25, 0.70), smoothstep(0.12, 0.55, ray.y));
    dusk = mix(dusk, vec3(0.12, 0.10, 0.39), smoothstep(0.44, 1.0, ray.y));
    dusk = mix(dusk, vec3(0.62, 0.53, 0.89), smoothstep(0.0, 0.48, -ray.y));
    dusk += starlight(ray);

    // Project onto a tangent plane 11 degrees above the entrance horizon.
    vec3 center = normalize(vec3(0.0, 0.201, -1.0));
    float facing = dot(ray, center);
    if (facing > 0.89) {
        vec2 uv = vec2(ray.x, dot(ray.yz, vec2(-center.z, center.y))) / (0.1307 * facing);
        vec2 p = vec2(dot(uv, vec2(0.949, 0.315)), dot(uv, vec2(-0.315, 0.949)));
        float r = length(p);
        vec3 gold = vec3(1.0, 0.68, 0.34);
        dusk += gold * (0.19 * exp(-2.6 * abs(r - 1.0)) + 0.21 * exp(-19.0 * abs(r - 1.0)));
        float disc = 1.0 - smoothstep(0.993, 1.007, r);
        if (r < 1.007) {
            dusk = mix(dusk, cloud_bands(p, r), disc);
        }

        // The near arc passes in front of the gas giant. The far arc vanishes behind it.
        float ring = length(p * vec2(1.0, 4.15));
        float visible = p.y < 0.0 ? 1.0 : 1.0 - disc;
        float main_arc = 1.0 - smoothstep(0.112, 0.142, abs(ring - 1.69));
        float smaller = 1.0 - smoothstep(0.014, 0.055, abs(ring - 1.91));
        float thread = 1.0 - smoothstep(0.0, 0.034, abs(ring - 1.45));
        float opacity = visible * (0.94 * main_arc + 0.88 * smaller + 0.79 * thread);
        dusk += gold * visible * 0.18 * exp(-6.5 * abs(ring - 1.69));
        dusk = mix(dusk, vec3(1.0, 0.96, 0.74), opacity);
    }
    ALBEDO = dusk;
}
