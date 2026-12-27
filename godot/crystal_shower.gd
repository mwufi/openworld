extends Node3D

const ISLANDS = preload("res://sky_realm.gd").ISLANDS
const COLORS = ["02dbe6", "f62281", "575aff", "ff8e10", "00eca3", "b83df8", "ff4265"]
const COUNT := 28
var _bodies: Array[RigidBody3D] = []
var _shadows: Array[MeshInstance3D] = []
var _jewels: Array[ArrayMesh] = []
var _hulls: Array[ConvexPolygonShape3D] = []
var _material := PhysicsMaterial.new()
var _contacts := 0
var _rng := RandomNumberGenerator.new()
var _shadow_mesh := PlaneMesh.new()


func _ready() -> void:
	_material.bounce = 0.78
	_material.friction = 0.66
	_build_colliders()
	_build_meshes()


func body_count() -> int:
	return _bodies.size()


func contact_count() -> int:
	return _contacts


func clear() -> void:
	for body in _bodies:
		body.queue_free()
	for shadow in _shadows:
		shadow.queue_free()
	_bodies.clear()
	_shadows.clear()
	_contacts = 0


func drop(viewer_position: Vector3, yaw: float) -> void:
	clear()
	var aim := Basis(Vector3.UP, yaw)
	var center := viewer_position + aim * Vector3.FORWARD * 4.1
	# Keep a burst near the edge of the entrance garden on the paving.
	if absf(center.x) < 4.5 and center.z >= -12:
		center.x = clampf(center.x, -2.4, 2.4)
		center.z = clampf(center.z, -8.5, -2.25)
	else:
		center.z = minf(center.z, -2.25)
	center.y = maxf(center.y, _floor_height(center) + 1.5)
	var offset := _rng.randi_range(0, COLORS.size() - 1)
	for i in COUNT:
		# Stagger the rows in depth so the hulls start clear of each other.
		var side := (i % 7 - 3) * .49 + _rng.randf_range(-.06, .06)
		var row := floorf(i / 7.0)
		var depth := (.4 if i % 2 else -.4) + _rng.randf_range(-.25, .25)
		var pos := center + aim * Vector3(side, row * .68 + absf(side) * .19, depth)
		var forward_speed := _rng.randf_range(-.9, .9)
		var speed := (
			aim * Vector3(_rng.randf_range(-.64, .64), _rng.randf_range(-1.0, 2.7), forward_speed)
		)
		_spawn(pos, speed, (i + offset + int(row) * 3) % COLORS.size())


func _spawn(pos: Vector3, velocity: Vector3, index: int) -> void:
	var body := RigidBody3D.new()
	body.position = pos
	body.rotation = Vector3(_rng.randf(), _rng.randf(), _rng.randf()) * TAU
	body.linear_velocity = velocity
	body.angular_velocity = (
		Vector3(_rng.randf(), _rng.randf(), _rng.randf()) * 9.0 - Vector3.ONE * 4.5
	)
	body.mass = .8 + index * .09
	body.gravity_scale = .82
	body.linear_damp = .32
	body.angular_damp = .9
	body.physics_material_override = _material
	body.max_contacts_reported = 8
	body.contact_monitor = true
	body.body_entered.connect(_on_contact.bind(body))
	_attach_shape(body, _hulls[index], Vector3.ZERO)
	var gem := MeshInstance3D.new()
	gem.mesh = _jewels[index]
	body.add_child(gem)
	add_child(body)
	_bodies.append(body)
	var shadow := MeshInstance3D.new()
	shadow.mesh = _shadow_mesh
	add_child(shadow)
	_shadows.append(shadow)


func _on_contact(other: Node, body: RigidBody3D) -> void:
	# Two jewels report the same impact. Count it only once.
	if other is StaticBody3D or other.get_instance_id() < body.get_instance_id():
		_contacts += 1


func _physics_process(_delta: float) -> void:
	for i in range(_bodies.size() - 1, -1, -1):
		var body := _bodies[i]
		if body.sleeping:
			continue
		var p := body.position
		if p.y < -12.0:
			body.queue_free()
			_shadows[i].queue_free()
			_bodies.remove_at(i)
			_shadows.remove_at(i)
			continue
		var h := _floor_height(p)
		var shadow := _shadows[i]
		shadow.visible = h >= 0
		shadow.position = Vector3(p.x, h + .018, p.z)
		shadow.scale = Vector3.ONE * clampf(1.0 - (p.y - h) * .13, .2, 1.)


func _floor_height(pos: Vector3) -> float:
	if absf(pos.x) <= 4.5 and pos.z >= -11 and pos.z <= 0:
		return 0.
	for island in ISLANDS:
		if Vector2(pos.x - island.x, pos.z - island.z).length() < island.w:
			return island.y
	return -100.


func _attach_shape(body: PhysicsBody3D, shape: Shape3D, p: Vector3) -> void:
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position = p
	body.add_child(collider)


func _build_colliders() -> void:
	var floor_body := StaticBody3D.new()
	var path := BoxShape3D.new()
	path.size = Vector3(9, 1, 11)
	_attach_shape(floor_body, path, Vector3(0, -.5, -5.5))
	var threshold := BoxShape3D.new()
	threshold.size = Vector3(9, 6, .25)
	_attach_shape(floor_body, threshold, Vector3(0, 3, .125))
	for island in ISLANDS:
		var disk := CylinderShape3D.new()
		disk.radius = island.w
		disk.height = 1.
		_attach_shape(floor_body, disk, Vector3(island.x, island.y - .5, island.z))
	add_child(floor_body)


func _build_meshes() -> void:
	# Shade each facet with the sky and a small moving glint as the jewels tumble.
	var shader := Shader.new()
	shader.code = """
shader_type spatial;
render_mode unshaded;
uniform vec3 hue;
varying vec3 paint;
void vertex() {
	vec3 n = normalize(MODEL_NORMAL_MATRIX * NORMAL);
	float light = dot(n, normalize(vec3(-.42,.8,.57)));
	vec3 shade = hue * vec3(.48,.41,.83) + vec3(.11,.015,.08);
	paint = mix(shade,hue,smoothstep(-.85,.54,light));
	paint = mix(paint, vec3(1.,.98,.86), .68*smoothstep(.45,1.,light));
	vec3 view = normalize(CAMERA_POSITION_WORLD - MODEL_MATRIX[3].xyz);
	paint += vec3(.92) * smoothstep(.91,1.,dot(n,normalize(view + vec3(.25,.5,.0))));
}
void fragment(){ ALBEDO = paint; }
"""
	for i in COLORS.size():
		var paint := ShaderMaterial.new()
		paint.shader = shader
		var color := Color(COLORS[i])
		paint.set_shader_parameter("hue", Vector3(color.r, color.g, color.b))
		var mesh := _cut(.20 + .018 * (i % 4))
		mesh.surface_set_material(0, paint)
		_jewels.append(mesh)
		var hull := ConvexPolygonShape3D.new()
		hull.points = mesh.get_faces()
		_hulls.append(hull)
	var ink := ShaderMaterial.new()
	ink.shader = Shader.new()
	ink.shader.code = """
shader_type spatial;
render_mode unshaded;
void fragment() {
	ALBEDO = vec3(.16,.04,.32);
	ALPHA = .35 * (1. - smoothstep(.08,.5,length(UV-.5)));
}
"""
	_shadow_mesh.material = ink
	_shadow_mesh.size = Vector2(.86, .86)


func _cut(radius: float) -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.set_smooth_group(-1)
	var top := Vector3.UP * .76
	var tip := Vector3.DOWN * 1.31
	for i in 7:
		var a := TAU * i / 7.
		var b := TAU * (i + 1) / 7.
		var first := Vector3(cos(a), .19, sin(a))
		var second := Vector3(cos(b), .19, sin(b))
		var left := Vector3(cos(a + .24), 0, sin(a + .24)) * .54 + top
		var right := Vector3(cos(b + .24), 0, sin(b + .24)) * .54 + top
		for vertex in [
			tip, second, first, first, second, left, left, second, right, top, left, right
		]:
			tool.add_vertex(vertex * radius)
	tool.generate_normals()
	return tool.commit()
