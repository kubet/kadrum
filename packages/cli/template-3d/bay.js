import * as T from './three.js';
import { cameraRay, placeCamera, resize } from './three-adapter.js';

// Match the dry shoreline to the collision circles in the game.
function landscape(scene, islands) {
  const rock = new T.CylinderGeometry(.68, 1, 1, 9);
  const cone = new T.ConeGeometry(1, 1, 7);
  const cliffs = [], trees = [];
  for (const [x, z, r] of islands) {
    cliffs.push([x, -.12, z, r * 1.24, .38, 0x8af5df], [x, .12, z, r, .55, 0xffc885],
      [x, 1.25, z, r * .78, 2.1, 0xac6764], [x, 2.23, z, r * .61, .42, 0x83ba61]);
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4, h = 2.3 + Math.sin(i + x), d = i ? r * .31 : 0;
      trees.push([x + Math.sin(a) * d, 2.3 + h / 2, z + Math.cos(a) * d, .86, h, i % 2 ? 0x158178 : 0x226975]);
    }
  }
  const material = new T.MeshLambertMaterial({ flatShading: true });
  function batch(geometry, objects) {
    const mesh = new T.InstancedMesh(geometry, material, objects.length);
    const matrix = new T.Matrix4(), tint = new T.Color();
    objects.forEach(([x, y, z, radius, height, color], i) => {
      mesh.setMatrixAt(i, matrix.makeScale(radius, height, radius).setPosition(x, y, z));
      mesh.setColorAt(i, tint.setHex(color));
    });
    scene.add(mesh);
    return mesh;
  }
  const solids = [batch(rock, cliffs), batch(cone, trees)];
  const peaks = [];
  for (let i = 0; i < 42; i++) {
    const a = i * Math.PI / 21, h = 12 + 8 * Math.cos(i * 2.36);
    peaks.push([82 * Math.sin(a), h / 2 - 2, 82 * Math.cos(a), 10, h, i % 2 ? 0x6a6598 : 0x485477]);
  }
  batch(cone, peaks);
  return solids;
}

// Two crossing wave trains break the sunlight into moving ribbons.
function ocean(scene) {
  const uniforms = { time: { value: 0 }, horizon: { value: scene.fog.color } };
  const water = new T.Mesh(new T.PlaneGeometry(340, 340), new T.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 point;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.);
        point = p.xz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `varying vec2 point;
      uniform float time;
      uniform vec3 horizon;
      void main() {
        vec2 p = point;
        float a = sin(p.y * 3. + .8 * sin(p.x * 2. + time) + time);
        float b = sin(p.y * 4. - p.x + 2. * sin(p.x * .7 - time));
        float d = distance(p, cameraPosition.xz);
        vec3 sea = mix(vec3(.015,.39,.45), vec3(.015,.17,.36), smoothstep(0., 42., d));
        sea += .042 * (a + b) + smoothstep(1.76, 2., a + b) * vec3(.65,.62,.49);
        float surf = smoothstep(53., 55., length(p) + .5 * a);
        sea = mix(sea, vec3(.55,.95,1.), surf * (.75 + .2 * b));
        gl_FragColor = vec4(mix(sea, horizon, smoothstep(45., 110., d)), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  water.rotation.x = -Math.PI / 2;
  scene.add(water);
  return water;
}

function sloop(scene) {
  const boat = new T.Group();
  scene.add(boat);
  function part(geometry, color, y) {
    const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({ color, side: T.DoubleSide, flatShading: true }));
    mesh.position.y = y;
    boat.add(mesh);
    return mesh;
  }
  const hull = part(new T.CylinderGeometry(1, .6, .48, 7), 0x233d66, .16);
  hull.scale.set(.65, 1, 1.29);
  const deck = part(new T.CylinderGeometry(1, 1, .09, 7), 0xf6ad58, .42);
  deck.scale.copy(hull.scale);
  part(new T.CylinderGeometry(.032, .05, 2.45, 6), 0x612f31, 1.68);
  function sail(points, color) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    part(geometry, color, 0);
  }
  sail([0,2.58,0, .04,.72,0, 1.06,.78,.62], 0xff5940);
  sail([0,2.32,0, -.04,.73,0, -.89,.74,-.45], 0xfff2be);
  sail([0,2.91,0, 0,2.61,0, -.55,2.77,.16], 0xffb400);
  const wake = part(new T.RingGeometry(.9, 1, 30, 1, .11, Math.PI - .22), 0xc3fffb, .025);
  wake.rotation.x = Math.PI / 2;
  return { boat, wake };
}

export function bay(canvas, islands, stones) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  const camera = new T.PerspectiveCamera(58, 1, .06, 170);
  const scene = new T.Scene();
  const day = new T.Color(0xffeac3), dusk = new T.Color(0xff8468);
  scene.fog = new T.Fog(day, 28, 106);
  scene.background = scene.fog.color;
  const sun = new T.DirectionalLight(0xffe2b4, 2.1);
  sun.position.set(-5, 9, 4);
  scene.add(sun, new T.HemisphereLight(0xfff6ea, 0x9acaee, 1.65));
  const skyGeo = new T.SphereGeometry(130, 32, 24);
  const sky = new T.Mesh(skyGeo, new T.ShaderMaterial({
    side: T.BackSide, uniforms: { horizon: { value: scene.fog.color } },
    vertexShader: `varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec3 dir;
      uniform vec3 horizon;
      void main() {
        vec3 d = normalize(dir);
        float sun = distance(d, normalize(vec3(-.41,.2,-1.)));
        vec3 sky = mix(horizon, vec3(.11,.38,.84), smoothstep(0., .68, d.y));
        sky += vec3(1.,.86,.39) * (.13 / (sun + .04) + 1. - smoothstep(.081,.082,sun));
        gl_FragColor = vec4(sky, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);
  const solids = landscape(scene, islands);
  const water = ocean(scene);
  solids.push(water);
  const { boat, wake } = sloop(scene);
  const gem = new T.Mesh(new T.OctahedronGeometry(.69), new T.MeshLambertMaterial({ color: 0xffce34, emissive: 0xce6500 }));
  gem.scale.y = 1.55;
  const halo = new T.Mesh(new T.TorusGeometry(1.24, .059, 5, 28), new T.MeshBasicMaterial({ color: 0xffed80 }));
  const markers = stones.map(([x, z]) => {
    const group = new T.Group();
    group.position.set(x, 1.45, z);
    group.add(gem.clone(), halo.clone());
    scene.add(group);
    return group;
  });
  scene.updateMatrixWorld();
  return {
    raycast: cameraRay(solids),
    resize: scale => resize(renderer, camera, scale),
    draw(time, sunset, player, pose, collected) {
      placeCamera(camera, pose);
      sky.position.copy(camera.position);
      scene.fog.color.lerpColors(day, dusk, sunset);
      water.material.uniforms.time.value = time;
      boat.position.set(player.x, 0, player.z);
      boat.rotation.set(.017 * Math.cos(time * 2), -player.yaw, .045 * Math.sin(time * 2.7), 'YXZ');
      wake.visible = player.speed > .5;
      wake.scale.set(.75 + .055 * player.speed, .82 + .26 * player.speed, 1);
      for (let i = 0; i < markers.length; i++) {
        const m = markers[i];
        m.visible = !collected.has(i);
        if (!m.visible) continue;
        m.position.y = 1.51 + .19 * Math.sin(time * 3 + i);
        m.rotation.y = Math.atan2(camera.position.x - m.position.x, camera.position.z - m.position.z);
        m.children[0].rotation.y = time * 2;
      }
      renderer.render(scene, camera);
    },
  };
}
