extends Node3D

# Coordinates are shared with the doorway. Island entries are x, height, z, radius.
const ISLANDS = [
	Vector4(-10, 2, -16, 4.4),
	Vector4(9, 0, -15, 3.5),
	Vector4(0, 1, -28, 6.5),
	Vector4(-15, 4, -36, 4.8),
	Vector4(14, 5, -30, 4.2),
	Vector4(7, 2, -43, 5)
]
const IVORY = Color("ffe5d2")
const GOLD = Color("ffb958")
const LIGHT = Color("fff6af")
const STONE = Color("9e72af")
const MEADOW = Color("8e52ae")
const DARK = Color("52387c")
const PETALS = [Color("ff8fb9"), Color("ffb1bc"), Color("ee659d"), Color("df4195")]
const FLOWERS = [LIGHT, Color("ffa575"), Color("ff76ad"), Color("fdd0f9")]
var rng := RandomNumberGenerator.new()
var batches := {}
var motes: Node3D


func _ready():
	rng.seed = 2471
	# A transparent viewport suppresses the default sky background.
	# A far sphere keeps the procedural sky on all opaque pixels.
	var sky := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = 240.0
	sphere.height = 480.0
	sphere.radial_segments = 32
	sphere.rings = 16
	sky.mesh = sphere
	sky.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var sky_material := ShaderMaterial.new()
	sky_material.shader = preload("res://dusk.gdshader")
	sky.material_override = sky_material
	add_child(sky)
	var world := WorldEnvironment.new()
	world.environment = Environment.new()
	world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment.ambient_light_color = Color("fff0fb")
	add_child(world)
	_horizon()
	_promontory()
	for i in ISLANDS.size():
		_garden(ISLANDS[i], i)
	_bake()
	motes = Node3D.new()
	add_child(motes)
	for i in 460:
		var size := _r(.012, .046)
		_gem(Vector3(_r(-19, 19), _r(.2, 13), _r(-47, -1)), Vector3(size, size * 1.9, size), LIGHT)
	_bake(true)


func _process(_delta):
	motes.position.y = .28 * sin(Time.get_ticks_msec() * .00102)
	motes.position.x = .39 * sin(Time.get_ticks_msec() * .00059)


func _r(a: float, b: float) -> float:
	return rng.randf_range(a, b)


func _radial(a: float) -> Vector3:
	return Vector3(cos(a), 0, sin(a))


func _pick(colors: Array) -> Color:
	return colors[rng.randi_range(0, colors.size() - 1)]


# Group nearby shapes together for camera frustum culling. The shader paints
# plum shadows and soft aerial perspective without a shadow map.
func _bake(floating := false):
	var material := ShaderMaterial.new()
	material.shader = Shader.new()
	material.shader.code = """
shader_type spatial;
render_mode unshaded, cull_back;
varying vec3 paint;
void vertex() {
	vec3 n = normalize(MODEL_NORMAL_MATRIX * NORMAL);
	float sun = dot(n, normalize(vec3(-0.62,0.84,-0.34)));
	vec3 shade = mix(vec3(.53,.41,.72), vec3(1.07,1.01,1.01), smoothstep(-.6,.85,sun));
	shade *= .93 + .08*n.y;
	vec3 color = COLOR.rgb * shade + vec3(.12,.06,.18)*(1.-shade);
	if (COLOR.r > .98 && COLOR.g > .92 && COLOR.b < .75) color = COLOR.rgb;
	float d = length((MODELVIEW_MATRIX * vec4(VERTEX,1.)).xyz);
	float haze = smoothstep(5.,75.,d);
	paint = mix(color,vec3(.93,.66,.9),haze*.8);
}
void fragment() { ALBEDO = paint; }
"""
	var shapes := {"box": BoxMesh.new(), "gem": _facets(), "column": _facets(true), "bud": _bud()}
	for shape in batches:
		for list in batches[shape].values():
			var mesh := MultiMesh.new()
			mesh.transform_format = MultiMesh.TRANSFORM_3D
			mesh.use_colors = true
			mesh.mesh = shapes[shape]
			mesh.instance_count = list.size()
			for i in list.size():
				mesh.set_instance_transform(i, list[i][0])
				mesh.set_instance_color(i, list[i][1])
			var batch := MultiMeshInstance3D.new()
			batch.multimesh = mesh
			batch.material_override = material
			if floating:
				motes.add_child(batch)
			else:
				add_child(batch)
	batches.clear()


# Grass, petals and motes are just a few pixels wide. Give them eight
# facets each, keeping the 24-face silhouette for trees and large rocks.
func _bud() -> ArrayMesh:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	surface.set_smooth_group(-1)
	for i in 4:
		var b := _radial(i * TAU / 4.) * 1.22
		var c := _radial((i + 1) * TAU / 4.) * 1.22
		for p in [Vector3.DOWN, c, b, Vector3.UP, b, c]:
			surface.add_vertex(p)
	surface.generate_normals()
	return surface.commit()


func _facets(column := false) -> ArrayMesh:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	surface.set_smooth_group(-1)
	var count := 10 if column else 6
	for i in count:
		var a := TAU * i / count
		var step := TAU / count
		var offset := 0. if column else step * .5
		var height := .5 if column else .43
		var b := _radial(a) - Vector3.UP * height
		var c := _radial(a + step) - Vector3.UP * height
		var d := _radial(a + offset) + Vector3.UP * height
		var e := _radial(a + offset + step) + Vector3.UP * height
		var cap := Vector3.UP * (.5 if column else 1.)
		for p in [b, c, d, d, c, e, -cap, c, b, cap, d, e]:
			surface.add_vertex(p)
	surface.generate_normals()
	return surface.commit()


func _place(kind: String, p: Vector3, size: Vector3, color: Color, rot := Basis.IDENTITY):
	if kind == "gem" and size.x < .1 and size.z < .1:
		kind = "bud"
	if not batches.has(kind):
		batches[kind] = {}
	var span := 36.0 if p.length() > 55.0 else 10.0
	if kind == "bud" and absf(p.x) < 5. and p.z > -11.:
		span = 2.75
	var cell := Vector3i(floori(p.x / span), int(span), floori(p.z / span))
	if not batches[kind].has(cell):
		batches[kind][cell] = []
	var transform := Transform3D(rot * Basis.from_scale(size), p)
	batches[kind][cell].append([transform, color])


func _box(p: Vector3, size: Vector3, c: Color, a := 0.):
	_place("box", p, size, c, Basis(Vector3.UP, a))


func _gem(p: Vector3, r: Vector3, c: Color):
	_place("gem", p, r, c, Basis(Vector3.UP, _r(0, TAU)))


func _column(p: Vector3, r: float, h: float, c: Color):
	_place("column", p, Vector3(r, h, r), c)


func _branch(p: Vector3, end: Vector3, r: float, c: Color):
	var axis := end - p
	_place(
		"column",
		(p + end) * .5,
		Vector3(r, axis.length(), r),
		c,
		Basis(Quaternion(Vector3.UP, axis.normalized()))
	)


func _tree(p: Vector3, scale_by: float):
	_gem(p + Vector3.UP * .04, Vector3(1.53, .14, .82) * scale_by, DARK)
	var center := p + Vector3(.22, 1.47, .05) * scale_by
	_branch(p, center, .18 * scale_by, Color("67345f"))
	for i in 6:
		var end := (
			center + (_radial(i * 1.26) * _r(.6, 1.14) + Vector3.UP * _r(.76, 1.77)) * scale_by
		)
		if i == 5:
			end = center + Vector3.UP * scale_by * 2.24
		_branch(center.lerp(p, _r(.05, .3)), end, .084 * scale_by, Color("71355d"))
		_gem(end, Vector3(1.17, .83, 1.02) * scale_by, Color("dc4f98"))
		for j in 5:
			var foliage := end + (_radial(j * 1.26) * .75 + Vector3.UP * _r(.0, .49)) * scale_by
			_gem(foliage, Vector3(.79, .62, .72) * scale_by, _pick(PETALS))


func _pillar(p: Vector3, h: float, r: float, lit := false):
	_place("gem", p + Vector3(.1, .027, .08), Vector3(r * 2.32, .029, r * 2.07), STONE)
	_box(p + Vector3.UP * .12, Vector3(r * 3.1, .24, r * 3.1), STONE)
	_column(p + Vector3.UP * .28, r * 1.38, .2, IVORY)
	_column(p + Vector3.UP * h * .5, r, h, IVORY)
	for height in [.4, h - .19]:
		_column(p + Vector3.UP * height, r * 1.09, .067, GOLD)
	_column(p + Vector3.UP * (h - .1), r * 1.26, .14, IVORY)
	_box(p + Vector3.UP * h, Vector3(r * 3., .14, r * 3.), IVORY)
	if lit:
		_column(p + Vector3.UP * (h + .1), r * 1.1, .14, GOLD)
		_gem(p + Vector3.UP * (h + .41), Vector3(.18, .27, .18), LIGHT)


func _plant(p: Vector3, h: float):
	var dir := _radial(_r(0, TAU))
	for i in 3:
		var top := p + Vector3.UP * h * _r(.44, 1.) + dir * h * (i - 1) * .57
		_place(
			"gem",
			(p + top) * .5,
			Vector3(.055, h * .63, .052),
			_pick([Color("693893"), Color("b550b9"), Color("543d88")]),
			Basis(Quaternion(Vector3.UP, (top - p).normalized()))
		)
	if rng.randf() < .65:
		_gem(p + Vector3.UP * h, Vector3(.083, .093, .076), _pick(FLOWERS))


func _promontory():
	_box(Vector3(0, -.57, -5.48), Vector3(9., 1., 10.94), MEADOW)
	for side in [-1., 1.]:
		for i in 11:
			_gem(
				Vector3(4.2 * side, -1.47, -i - .53),
				Vector3(_r(.6, 1.4), _r(1.42, 1.65), .51),
				STONE
			)
			_box(Vector3(1.64 * side, .004, -i - .5), Vector3(.31, .11, .98), IVORY)
			_box(Vector3(1.39 * side, .0, -i - .5), Vector3(.044, .04, .994), GOLD)
		for z in [-2., -6., -10.]:
			_pillar(Vector3(1.95 * side, 0, z), .97, .22, true)
		for i in 160:
			_plant(Vector3(_r(1.88, 4.53) * side, -.065, _r(-10.95, -.53)), _r(.14, .62))
		for i in 14:
			_gem(
				Vector3(_r(2.4, 4.48) * side, -.095, _r(-10.6, -.55)),
				Vector3(.39, _r(.23, .67), .42),
				_pick([STONE, DARK, MEADOW])
			)
	_tree(Vector3(-4.01, 0, -6.34), .92)
	_tree(Vector3(3.94, 0, -4.15), .84)
	_pillar(Vector3(-3.25, 0, -2.68), 2.86, .36)
	_pillar(Vector3(3.46, 0, -8.74), 3.13, .36)
	for i in 11:
		for j in 3:
			_box(
				Vector3((j - 1) * .97, -.09, -i - .5),
				Vector3(.951, .18, .98),
				_pick([IVORY, Color("f2d1d1"), Color("ffe3d7"), Color("edc7c8")])
			)
	var center := Vector3(0, 0, -6)
	for i in 3:
		_column(
			center + Vector3.UP * (.012 + .01 * i), 1.32 - .11 * i, .02, [GOLD, STONE, IVORY][i]
		)
	for i in 8:
		var angle := TAU * i / 8.
		_box(
			center + _radial(angle) * .64 + Vector3.UP * .045,
			Vector3(.3, .015, .3),
			GOLD,
			PI / 4. - angle
		)
	_column(center + Vector3.UP * .07, .4, .09, GOLD)


func _island(p: Vector3, r: float):
	_column(p - Vector3.UP * (r * .6), r * .84, r, DARK)
	_gem(p - Vector3.UP * (r * 1.05), Vector3(.74, .62, .71) * r, STONE)
	for i in 13:
		var edge := p + _radial(TAU * i / 13.) * r * .75
		var h := _r(.42, 1.08) * r
		_column(
			edge - Vector3.UP * (h * .5 + .27),
			r * _r(.18, .31),
			h,
			_pick([STONE, DARK, Color("664785")])
		)
		_gem(edge - Vector3.UP * (h + .16), Vector3(.22, minf(.61, h / r), .2) * r, DARK)
		_gem(edge - Vector3.UP * .32, Vector3(.24, .084, .24) * r, MEADOW)
		var front := p + (edge - p) * 1.33
		for j in (i * 7) % 5 + 1:
			var vine := front - Vector3.UP * (j * .088 * r + .055)
			vine.x += sin(i + j) * .048 * r
			var scale_by := r * (.145 - j * .015)
			_place(
				"gem",
				vine,
				Vector3(1, .87, 1) * scale_by,
				Color("b54ea0") if i % 3 else Color("6a49a2")
			)
	_column(p - Vector3.UP * .175, r, .35, MEADOW)


func _garden(data: Vector4, index: int):
	var p := Vector3(data.x, data.y, data.z)
	var r := data.w
	_island(p, r)
	for i in 90:
		_plant(p + _radial(i * 2.4) * _r(.68 if index == 2 else .22, .95) * r, _r(.22, .58))
	for side in [-1., 1.]:
		var offset := Vector3(side * .57, 0, -.47) * r
		_tree(p + offset, _r(.95, 1.45) * (.79 if index == 2 else 1.))
		if index == 2:
			for z in [-2., .0, 2.]:
				_pillar(p + Vector3(side * 2.42, 0, z), 2.86, .26)
		else:
			_pillar(p + Vector3(side * .36, 0, .33) * r, _r(1.27, 3.5), .33, true)
	if index == 2:
		_box(p + Vector3(0, 3., 0), Vector3(5.98, .36, 5.03), IVORY)
		_box(p + Vector3(0, 3.22, 0), Vector3(6.16, .1, 5.16), GOLD)
		_box(p + Vector3(0, 3.41, 0), Vector3(6.31, .34, 5.32), IVORY)
		_column(p + Vector3.UP * .04, 3.8, .14, IVORY)
		_column(p + Vector3.UP * .117, 2.53, .018, GOLD)
		_column(p + Vector3.UP * .13, 2.38, .014, IVORY)
		for i in 12:
			_box(
				p + _radial(i * PI / 6.) * 1.77 + Vector3.UP * .14,
				Vector3(.41, .02, .41),
				GOLD,
				PI / 4. - i * PI / 6.
			)


func _horizon():
	# Layered cloud banks and little satellites, all outside the flight area.
	for i in 68:
		var p := _radial(i * 2.4) * _r(53, 93) + Vector3(0, _r(-22, 16), -22)
		if p.y > 1. and p.z < -30 and absf(p.x) < 28:
			p.y = -9
		var size := _r(.55, 1.8)
		for j in 6:
			var offset := _radial(i * 2.4 + PI / 2.) * _r(-7, 7)
			_gem(p + offset, Vector3(_r(4, 8), _r(.5, 1.93), _r(3, 7)) * size, Color("ffdfed"))
	for i in 45:
		var p := _radial(i * 2.4) * _r(33, 61) + Vector3(0, _r(-17, 14), -23)
		if p.z < -35 and absf(p.x) < 12:
			p.y = -11.
		var r := _r(.3, 2.8)
		_gem(p, Vector3(1, .9, 1) * r, STONE)
		_gem(p - Vector3.UP * r * .88, Vector3(.65, .7, .65) * r, DARK)
