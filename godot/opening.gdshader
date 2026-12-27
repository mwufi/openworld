shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_always, blend_mul, fog_disabled;

// A transparent window and multiplicative blending clear the framebuffer
// without copying textures or reading pixels back from WebGL.
varying vec2 point;
void vertex() {
    point = VERTEX.xy + vec2(0.0, 2.45);
}
void fragment() {
    vec2 p = vec2(point.x, max(point.y - 3.1, 0.0));
    if (dot(p,p) > 1.8 * 1.8) discard;
    ALBEDO = vec3(0.0);
    ALPHA = 0.0;
}
