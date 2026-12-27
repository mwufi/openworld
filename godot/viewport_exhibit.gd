extends Node3D

const SIZE := Vector2i(740, 808)
const MINT := Color("87ffcf")
const PAPER := Color("fff2d5")
const PURPLE := Color("342754")
const BALL_COLORS := [MINT, Color("ff8ab0"), Color("ffc564"), Color("a5c0ff"), Color("e697ff")]
const PEGS := [Vector3(160, 283, 36), Vector3(370, 363, 56), Vector3(580, 283, 36)]
const RAILS := [[Vector2(94, 489), Vector2(244, 545)], [Vector2(646, 489), Vector2(496, 545)]]
var screen := SubViewport.new()
var display := MeshInstance3D.new()
var board := Control.new()
var balls := Node2D.new()
var counter: Label
var impact_label: Label
var hits := 0
var rng := RandomNumberGenerator.new()
var shown := false


class Marble:
	extends RigidBody2D
	var tint: Color

	func _draw() -> void:
		draw_circle(Vector2(0, 4), 23, Color("140d36aa"), true, -1, true)
		draw_circle(Vector2.ZERO, 22, Color("fff9e7"), true, -1, true)
		draw_circle(Vector2.ZERO, 19, tint.darkened(.35), true, -1, true)
		draw_circle(Vector2(-1, -3), 17, tint, true, -1, true)
		draw_circle(Vector2(-6, -8), 6, Color.WHITE, true, -1, true)
		draw_circle(Vector2(4, -10), 2, Color.WHITE, true, -1, true)


func _ready() -> void:
	# The viewport owns a separate physics space and an ordinary Godot UI.
	screen.size = SIZE
	screen.world_2d = World2D.new()
	screen.disable_3d = true
	screen.transparent_bg = true
	screen.render_target_update_mode = SubViewport.UPDATE_DISABLED
	add_child(screen)
	screen.add_child(board)
	board.size = Vector2(SIZE)
	board.draw.connect(_draw_board)
	board.add_child(balls)
	_build_obstacles()
	_label("Godot SubViewport", Vector2(110, 28), 43, PAPER)
	_label("LIVE", Vector2(601, 38), 32, MINT)
	counter = _label("", Vector2(44, 638), 38, PAPER)
	impact_label = _label("", Vector2(467, 638), 38, MINT)
	_label("E", Vector2(69, 717), 34, PURPLE)
	_label("Add balls", Vector2(127, 715), 37, PAPER)
	_label("V", Vector2(489, 717), 34, PURPLE)
	_label("Close", Vector2(548, 715), 37, PAPER)
	var quad := QuadMesh.new()
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.no_depth_test = true
	mat.render_priority = 120
	mat.albedo_texture = screen.get_texture()
	display.mesh = quad
	display.material_override = mat
	display.visible = false
	add_child(display)
	board.process_mode = Node.PROCESS_MODE_DISABLED
	clear()


func show_panel(on: bool) -> void:
	if shown != on:
		shown = on
		display.visible = on
		screen.render_target_update_mode = (
			SubViewport.UPDATE_ALWAYS if on else SubViewport.UPDATE_DISABLED
		)
		board.process_mode = Node.PROCESS_MODE_INHERIT if on else Node.PROCESS_MODE_DISABLED
	if not on:
		return
	# Keep the panel attached to the left of the view as FOV and aspect change.
	var camera := get_parent() as Camera3D
	var size := camera.get_viewport().get_visible_rect().size
	var depth := .19
	var height := 2. * depth * tan(deg_to_rad(camera.fov) * .5)
	var width := height * size.aspect()
	var ratio := minf(height * .635 / SIZE.y, width * .86 / SIZE.x)
	display.scale = Vector3(SIZE.x * ratio, SIZE.y * ratio, 1)
	display.position = Vector3(-width * .455 + SIZE.x * ratio * .5, 0, -depth)
	display.rotation = Vector3(-.018, .085, -.014)


func clear() -> void:
	for body in balls.get_children():
		balls.remove_child(body)
		body.queue_free()
	hits = 0
	impact_label.text = "0 hits"
	pulse()
	pulse()


func pulse() -> void:
	for i in 4:
		if balls.get_child_count() >= 32:
			var oldest := balls.get_child(0)
			balls.remove_child(oldest)
			oldest.queue_free()
		var ball := Marble.new()
		ball.tint = BALL_COLORS[rng.randi_range(0, BALL_COLORS.size() - 1)]
		ball.gravity_scale = .47
		ball.physics_material_override = PhysicsMaterial.new()
		ball.physics_material_override.bounce = .93
		ball.physics_material_override.friction = .04
		ball.linear_damp_mode = RigidBody2D.DAMP_MODE_REPLACE
		ball.linear_damp = .02
		ball.position = Vector2(
			119 + i * 164 + rng.randf_range(-28, 28), 161 + ((balls.get_child_count() / 4) % 2) * 56
		)
		ball.linear_velocity = Vector2(rng.randf_range(-280, 280), rng.randf_range(125, 360))
		var shape := CircleShape2D.new()
		shape.radius = 22
		_shape(ball, shape)
		ball.max_contacts_reported = 6
		ball.contact_monitor = true
		ball.body_entered.connect(_impact.bind(ball))
		balls.add_child(ball)
	counter.text = "RigidBody2D  ×  %d" % balls.get_child_count()


func _impact(other: Node, ball: Marble) -> void:
	if not other is StaticBody2D:
		return
	hits += 1
	impact_label.text = "1 hit" if hits == 1 else "%d hits" % hits
	# Give the pinball table a gentle kick each time a ball reaches the bottom.
	if ball.position.y > 576:
		ball.linear_velocity = Vector2(rng.randf_range(-310, 310), rng.randf_range(-655, -495))


func _shape(body: PhysicsBody2D, shape: Shape2D, pos := Vector2.ZERO) -> void:
	var collision := CollisionShape2D.new()
	collision.shape = shape
	collision.position = pos
	body.add_child(collision)


func _build_obstacles() -> void:
	var table := StaticBody2D.new()
	board.add_child(table)
	var corners := [Vector2(34, 118), Vector2(706, 118), Vector2(706, 620), Vector2(34, 620)]
	for i in 4:
		var wall := SegmentShape2D.new()
		wall.a = corners[i]
		wall.b = corners[(i + 1) % 4]
		_shape(table, wall)
	for peg in PEGS:
		var circle := CircleShape2D.new()
		circle.radius = peg.z
		_shape(table, circle, Vector2(peg.x, peg.y))
	for rail in RAILS:
		var segment := CapsuleShape2D.new()
		segment.radius = 13
		segment.height = rail[0].distance_to(rail[1]) + 26
		_shape(table, segment, (rail[0] + rail[1]) * .5)
		table.get_child(-1).rotation = rail[0].angle_to_point(rail[1]) - PI * .5


func _label(text: String, pos: Vector2, px: int, color: Color) -> Label:
	var label := Label.new()
	label.position = pos
	label.text = text
	label.add_theme_color_override("font_color", color)
	label.add_theme_font_size_override("font_size", px)
	var font := FontVariation.new()
	font.base_font = ThemeDB.fallback_font
	font.variation_embolden = .63
	label.add_theme_font_override("font", font)
	board.add_child(label)
	return label


func _rounded(rect: Rect2, r: int, color: Color, edge := Color.TRANSPARENT, weight := 0) -> void:
	var box := StyleBoxFlat.new()
	box.bg_color = color
	box.set_corner_radius_all(r)
	box.set_border_width_all(weight)
	box.border_color = edge
	board.draw_style_box(box, rect)


func _draw_board() -> void:
	_rounded(Rect2(6, 13, 728, 792), 42, Color("150c39"))
	_rounded(Rect2(6, 3, 728, 790), 42, PURPLE, Color("cbb0ff"), 5)
	# Draw the nested viewport glyph, live indicator and keyboard prompts.
	_rounded(Rect2(40, 34, 51, 40), 8, PURPLE, MINT, 5)
	_rounded(Rect2(49, 43, 25, 19), 4, MINT)
	_rounded(Rect2(558, 32, 136, 50), 25, Color("274351"))
	board.draw_circle(Vector2(582, 57), 8, MINT)
	_rounded(Rect2(34, 118, 672, 502), 26, Color("191639"), Color("6959a5"), 4)
	for x in range(58, 700, 39):
		for y in range(142, 620, 39):
			board.draw_circle(Vector2(x, y), 2.6, Color("57467e"))
	for peg in PEGS:
		var c := Vector2(peg.x, peg.y)
		var rim := MINT if peg.z > 40 else Color("ce98ff")
		board.draw_circle(c, peg.z + 10, Color("7053bb44"))
		board.draw_circle(c, peg.z, rim, true, -1, true)
		board.draw_circle(c, peg.z - 6, Color("6540a1"), true, -1, true)
		var star := PackedVector2Array()
		for j in 8:
			star.append(c + Vector2.from_angle(j * PI / 4.) * peg.z * (.58 if j % 2 == 0 else .17))
		board.draw_colored_polygon(star, PAPER)
	for rail in RAILS:
		board.draw_line(rail[0], rail[1], MINT, 26, true)
		for p in rail:
			board.draw_circle(p, 13, MINT, true, -1, true)
			board.draw_circle(p, 5, PURPLE, true, -1, true)
	_rounded(Rect2(44, 714, 69, 52), 12, MINT)
	_rounded(Rect2(466, 714, 69, 52), 12, Color("cfb4ff"))
