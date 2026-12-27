extends Node3D

const HEIGHT := 1.6
const OPENING := 1.8
const SPRING := 3.1
const ISLANDS = preload("res://sky_realm.gd").ISLANDS
var host
var exhibit := preload("res://viewport_exhibit.gd").new()
var shower := preload("res://crystal_shower.gd").new()
var version: String = Engine.get_version_info().string.split("-")[0]
var camera := Camera3D.new()
var star := Node3D.new()
var elapsed := 0.0
var collected := false
enum Draw { IDLE, PREVIEW, ACTIVE, OCCLUDED }
var draw_mode := Draw.ACTIVE
var pickup_radius := 1.22
var masonry := {}
var opening := MeshInstance3D.new()

func _ready() -> void:
	add_child(preload("res://sky_realm.gd").new())
	camera.near = 0.015
	camera.far = 600.0
	camera.fov = 62.0
	add_child(camera)
	camera.add_child(exhibit)
	_build_door()
	_build_opening()
	_build_star()
	add_child(shower)
	if OS.has_feature("web"):
		host = JavaScriptBridge.get_interface("doorway")

func _step(p: Vector3, motion: Vector3) -> Vector3:
	# Godot decides where the visitor may fly and when the exit can be used.
	var to := p + motion
	to.x = clampf(to.x, -23, 23)
	to.z = clampf(to.z, -45, 0.4)
	var floor_y := HEIGHT
	for i in ISLANDS:
		if Vector2(to.x - i[0], to.z - i[2]).length() < i[3]:
			floor_y = i[1] + HEIGHT
	to.y = clampf(to.y, floor_y, 13.0)
	if to.z > -0.6:
		# Keep the visitor on the near side of the frame until aligned.
		var limit := OPENING - 0.21
		if p.z <= -0.6 and Vector2(to.x, maxf(0.0, to.y - SPRING)).length() > limit:
			to.z = -0.6
		else:
			to.x = clampf(to.x, -limit, limit)
			to.y = minf(to.y, SPRING + sqrt(maxf(0, limit * limit - to.x * to.x)))
		if to.z >= 0 and to.y > HEIGHT + 0.08:
			to.z = -0.06
			to.y = move_toward(to.y, HEIGHT, motion.length() * 1.5)
	return to

func _process(delta: float) -> void:
	elapsed += delta
	star.rotation.y = elapsed * 1.3
	star.position.y = 1.55 + 0.15 * sin(elapsed * 2.5)
	if not host:
		return
	# The incoming pose uses coordinates local to the entrance. Godot
	# decides the speed, altitude, collisions, action and inventory change.
	var frame = host.sample()
	# From the garden side the star needs to clear the portal sightline.
	if frame.gardenStart and star.position.x == 0:
		star.position.x = 1.3
		star.position.z = -6.65
		star.scale = Vector3.ONE * 0.82
		pickup_radius = 1.55
	if frame.drawMode != draw_mode:
		draw_mode = frame.drawMode
		# An idle game must still poll the bridge to wake up, but never
		# draw a second 3D scene under the active world.
		RenderingServer.render_loop_enabled = draw_mode == Draw.ACTIVE or draw_mode == Draw.PREVIEW
		# Web exports share the browser's animation clock. A low FPS cap
		# can sleep on that thread and stall other games sharing the site.
		Engine.max_fps = 0 if frame.gardenStart else [4, 30, 0][draw_mode]
	if draw_mode == Draw.IDLE:
		return
	opening.visible = frame.gardenStart and frame.inside and frame.view
	if frame.gardenStart and not get_viewport().transparent_bg:
		get_viewport().transparent_bg = true
	var p := Vector3(frame.x, frame.y, frame.z)
	collected = frame.hasStar
	if frame.reset:
		shower.clear()
		exhibit.clear()
	if frame.inside:
		var heading := Vector3(frame.side, 0, -frame.forward).limit_length()
		var step := heading.rotated(Vector3.UP, frame.yaw) * 4.45
		step.y = frame.lift * 3.9
		p = _step(p, step * frame.dt)
		if not frame.embedded:
			p.z = minf(p.z, -0.85)
		if frame.action:
			shower.drop(p, frame.yaw)
			if frame.inspect:
				exhibit.pulse()
		if not collected and p.distance_to(star.position) < pickup_radius:
			collected = true
	star.visible = not collected
	camera.position = p
	if opening.visible:
		# The eye can reach the threshold on the handoff frame.
		camera.position.z = minf(p.z, -0.03)
	camera.rotation = Vector3(frame.pitch, frame.yaw, 0)
	camera.fov = frame.fov
	exhibit.show_panel(frame.inspect)
	host.present(p.x, p.y, p.z, collected, version, shower.body_count(), shower.contact_count(), exhibit.balls.get_child_count() if frame.inspect else 0)

func _material(hex: String, bright := false) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(hex)
	if bright:
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return mat

func _part(parent: Node3D, shape: Mesh, mat: Material, pos: Vector3) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.mesh = shape
	instance.material_override = mat
	instance.position = pos
	parent.add_child(instance)
	return instance

func _block(dim: Vector3, pos: Vector3, mat: Material, angle := 0.0) -> void:
	if not masonry.has(mat):
		masonry[mat] = []
	masonry[mat].append(Transform3D(Basis(Vector3.BACK, angle) * Basis.from_scale(dim), pos))

func _build_door() -> void:
	var stone := _material("b7a1da")
	var trim := _material("ffe3a1", true)
	var seam := _material("fffbe4", true)
	for side in [-1, 1]:
		_block(Vector3(0.69, 3.1, 0.58), Vector3(side * 2.145, 1.55, -0.29), stone)
		_block(Vector3(0.88, 0.36, 0.76), Vector3(side * 2.22, 0.18, -0.38), stone)
		_block(Vector3(0.09, 3.1, 0.7), Vector3(side * 1.84, 1.55, -0.35), seam)
		_block(Vector3(0.05, 3.1, 0.7), Vector3(side * 2.32, 1.55, -0.35), trim)
		_block(Vector3(0.92, 0.15, 0.82), Vector3(side * 2.22, 3.02, -0.41), trim)
	for i in 36:
		var a := PI * (i + 0.5) / 36
		var v := Vector3(cos(a), sin(a), 0)
		var center := Vector3(0, SPRING, 0)
		_block(Vector3(0.69, 0.22, 0.58), center + v * 2.145 + Vector3(0,0,-0.29), stone, a)
		_block(Vector3(0.09, 0.17, 0.08), center + v * 1.84 + Vector3(0,0,-0.615), seam, a)
		_block(Vector3(0.05, 0.21, 0.7), center + v * 2.32 + Vector3(0,0,-0.35), trim, a)
		if i % 3 == 1:
			_block(Vector3(0.1, 0.1, 0.04), center + v * 2.12 + Vector3(0,0,-0.6), trim, a+PI/4)
	_block(Vector3(0.48,0.48,0.84), Vector3(0,5.31,-0.42), trim, PI/4)
	_block(Vector3(0.28,0.28,0.12), Vector3(0,5.31,-0.83), seam, PI/4)

	# The stone, luminous trim and inner seam each use one draw call.
	for material in masonry:
		var stones: Array = masonry[material]
		var mesh := MultiMesh.new()
		mesh.transform_format = MultiMesh.TRANSFORM_3D
		mesh.mesh = BoxMesh.new()
		mesh.instance_count = stones.size()
		for i in stones.size():
			mesh.set_instance_transform(i, stones[i])
		var group := MultiMeshInstance3D.new()
		group.multimesh = mesh
		group.material_override = material
		add_child(group)
	masonry.clear()

# This mesh writes zero RGBA only where it passes the normal depth test.
# A nearer tree, pillar, crystal or pinball table stays in front.
func _build_opening() -> void:
	var shape := QuadMesh.new()
	shape.size = Vector2(OPENING*2, SPRING+OPENING)
	opening.mesh = shape
	opening.position.y = shape.size.y/2
	opening.visible = false
	opening.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var mask := ShaderMaterial.new()
	mask.shader = preload("res://opening.gdshader")
	mask.render_priority = -100
	opening.material_override = mask
	add_child(opening)


func _build_star() -> void:
	add_child(star)
	star.position = Vector3(0,1.55,-6)
	var gold := _material("ffbf31", true)
	var light := _material("fff8bd", true)
	var faces := SurfaceTool.new()
	faces.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 10:
		var v := []
		for k in [i, i+1]:
			var a: float = PI/2 + TAU * k / 10.0
			var radius := 0.5 if k % 2 == 0 else 0.235
			v.append(Vector3(cos(a),sin(a),0)*radius)
		for side in [-1,1]:
			faces.add_vertex(v[0])
			faces.add_vertex(v[1])
			faces.add_vertex(Vector3(0,0,0.19*side))
	faces.generate_normals()
	gold.cull_mode = BaseMaterial3D.CULL_DISABLED
	gold.shading_mode = BaseMaterial3D.SHADING_MODE_PER_PIXEL
	gold.emission_enabled = true
	gold.emission = Color("ff8612") * 0.55
	_part(star, faces.commit(), gold, Vector3.ZERO)
	var halo := TorusMesh.new()
	halo.inner_radius = 0.584
	halo.outer_radius = 0.605
	halo.rings = 44
	halo.ring_segments = 6
	_part(star, halo, light, Vector3.ZERO).rotation = Vector3(PI/2,0.42,-0.32)
