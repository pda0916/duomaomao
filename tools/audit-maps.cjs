// node tools/audit-maps.cjs [--json] — offline, full-detail scene graph before culling.
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')

async function main() {
  const html = require('../tests/partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
  const browser = await chromium.launch({channel: 'msedge', args: ['--mute-audio', '--disable-background-networking']})
  try {
    const page = await browser.newPage({isMobile: true, hasTouch: true, viewport: {width: 390, height: 680}, serviceWorkers: 'block'})
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', r => r.request().url() === 'https://localhost/'
      ? r.fulfill({contentType: 'text/html', body: html}) : r.abort())
    await page.addInitScript(() => {
      window.NoGpu = class {
        constructor() { this.domElement = document.createElement('canvas'); this.shadowMap = {} }
        setSize(w, h) { this.domElement.width = w; this.domElement.height = h }
        setPixelRatio(n) { this.ratio = n }
        getPixelRatio() { return this.ratio }
        render() {}
      }
      window.WebSocket = class { constructor() { this.readyState = 3 } close() {} }
      const raf = requestAnimationFrame.bind(window)
      window.requestAnimationFrame = fn => fn.name === 'animate' ? 0 : raf(fn)
    })
    await page.goto('https://localhost/', {timeout: 90000})
    const ids = await page.evaluate(() => {
      mp.isHost = false
      mp.transport = 'central'
      mp.battle = true
      window.GameAssets = {navigation: null}
      return Object.keys(stationMaps)
    })
    assert.equal(ids.length, 20)
    // Use the very same analysis as the live models. The bodies share an
    // edge; only the injected panels compete, and only the loose drawer and
    // its attached handle lack a connection to the floor.
    const fixture = await page.evaluate(scan, 'fixture')
    assert.deepEqual(fixture.conflicts.map(c=>[c.plane,c.area]).sort(), [['x1:0.5',.36], ['y1:1',.36]])
    assert.deepEqual(fixture.unsupported.map(s=>s.name).sort(), ['drawer','handle'])
    assert.deepEqual(fixture.duplicates.map(d=>d.models), [['original','copy']])
    const results = [], json = process.argv.includes('--json')
    for (const id of ids) {
      const result = await page.evaluate(scan, id)
      results.push(result)
      if (!json) {
        console.log(id, result.faces, 'axis-aligned faces,', result.checked, 'solid parts,',
          result.conflicts.length, 'conflicts,', result.unsupported.length, 'unsupported,', result.details.length, 'small seams')
        for (const hit of result.duplicates) console.error('  duplicate', JSON.stringify(hit))
        for (const hit of result.conflicts) console.error('  overlap', JSON.stringify(hit))
        for (const hit of result.unsupported) console.error('  no support', JSON.stringify(hit))
      }
    }
    if (json) console.log(JSON.stringify(results))
    assert.deepEqual(errors, [])
    if (results.some(r => r.conflicts.length || r.unsupported.length || r.duplicates.length)) process.exitCode = 1
    else if (!json) console.log('PASS: regression fixtures and', ids.length, 'map scans. Use --json for coordinates including small seams.')
  } finally {
    await browser.close()
  }
}

function scan(id) {
  const fixture = id === 'fixture'
  const map = fixture ? 'home' : id
  applyMap(map, null, true)
  if (currentBase !== map) throw Error('Could not load map ' + map)
  const world = activeStation, root = fixture ? new THREE.Group() : world.root
  if (fixture) {
    function box(name,x,y,z,w,h,d) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshBasicMaterial({color:0x123400 + root.children.length}))
      mesh.position.set(x,y,z)
      mesh.name = name
      root.add(mesh)
    }
    box('column',0,.5,0,1,1,1)
    box('neighbor',-1,.5,0,1,1,1)
    box('carried',-1,1.2,0,.5,.4,.5)
    box('top',0,.94,0,.6,.12,.6)
    box('side',.44,.5,0,.12,.6,.6)
    box('drawer',2,1,0,.9,.3,.4)
    box('handle',2,1,.25,.5,.1,.1)
    box('original',-2,.5,0,.6,1,.6)
    const copy=root.children.at(-1).clone()
    copy.name='copy'
    root.add(copy)
  }
  root.updateMatrixWorld(true)

  const round = n => Math.round(n * 1e4) / 1e4
  const solids = [], surfaces = new Map(), volumes = new Map(), duplicates = []
  const labels = new Map(), collidables = new Set(MESH_COLLIDERS.map(c=>c.mesh)), opaque=[], blocks=[]
  for (const item of (MAP_ITEMS[id]||[])) for (const g of item.groups) labels.set(g, item.id)
  for (const c of world.cover || []) {
    const g = root.getObjectByName(id + '-' + c.i)
    if (g) labels.set(g, c.type + '#' + c.i)
  }
  function label(node) {
    for (let p = node; p && p !== root; p = p.parent) {
      if (labels.has(p)) return labels.get(p)
      if (p.name) return p.name
    }
    return node.geometry.type
  }
  let meshes = 0, triangles = 0, faces = 0
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone()

  // A single baked mesh may contain many disjoint parts. Weld coincident
  // corners only for identifying components. Never let the bounds of a
  // complete building span empty space and prop up disconnected pieces.
  function parts(g, matrix) {
    const {position:p} = g.attributes, idx = g.index?.array
    const corners = new Map(), parent = new Int32Array(p.count)
    function find(i) {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]]
        i = parent[i]
      }
      return i
    }
    for (let i=0; i<p.count; i++) {
      const key = p.getX(i)+','+p.getY(i)+','+p.getZ(i)
      if (!corners.has(key)) corners.set(key,i)
      parent[i] = corners.get(key)
    }
    for (let i=0; i<(idx?.length??p.count); i+=3) {
      const x = find(idx ? idx[i] : i)
      parent[find(idx ? idx[i+1] : i+1)] = x
      parent[find(idx ? idx[i+2] : i+2)] = x
    }
    const chunks = new Map()
    for (let i=0; i<p.count; i++) {
      const x = find(i)
      if (!chunks.has(x)) chunks.set(x, new THREE.Box3())
      chunks.get(x).expandByPoint(a.fromBufferAttribute(p,i).applyMatrix4(matrix))
    }
    return chunks.values()
  }
  function gather(o, m) {
    const g = o.geometry, {position: p, color: v} = g.attributes
    const shell = fieldDetails.has(g) ? sceneryFieldShell(g,null,{fieldShells:0,removedFaces:0})?.near : null
    const idx = (shell || g).index?.array
    if (!p || o.material.visible === false || o.material.opacity < .18) return
    if (!g.boundingBox) g.computeBoundingBox()
    const box = g.boundingBox.clone().applyMatrix4(m)
    if (box.min.x > ROOM.x || box.max.x < -ROOM.x || box.min.z > ROOM.z || box.max.z < -ROOM.z ||
        box.max.y < -.06 || box.min.y > ROOM.h) return
    const name = label(o)
    const source = meshes++
    let targeted = collidables.has(o), scenery = false
    for (let node=o; node && node!==root; node=node.parent) {
      targeted ||= labels.has(node) || node.name.startsWith('taipei-shade-')
      scenery ||= node.userData.scenery || node.userData.animated
    }
    // Collision-bearing structures and named furniture are the primary
    // inspection domain. Also catch unregistered stand-alone solid boxes.
    // Aerial decorations (banners, ropes, birds) are not load-bearing.
    const standAlone = o.parent===root && g.type==='BoxGeometry' &&
      Math.min(box.max.x-box.min.x,box.max.y-box.min.y,box.max.z-box.min.z)>.03
    const structural = (targeted || standAlone) && !scenery && !o.userData.noCollider
    // An accidental second copy can share the first copy's material.
    // Check exact box geometry + transform separately from depth conflicts.
    if (structural && g.type==='BoxGeometry' && !o.material.transparent) {
      const {width:w,height:h,depth:d}=g.parameters
      if (Math.min(w,h,d)>.03 && Math.max(w*h,w*d,h*d)>=.04) {
        const signature=[w,h,d,...m.elements].map(round).join(',')
        const other=volumes.get(signature)
        if (other!==undefined) duplicates.push({models:[other,name],at:box.min.toArray().map(round),size:[w,h,d]})
        else volumes.set(signature,name)
      }
    }
    for(const part of g.type==='BufferGeometry' ? parts(g,m) : [box]) {
      if (part.min.x>ROOM.x || part.max.x< -ROOM.x || part.min.z>ROOM.z || part.max.z< -ROOM.z ||
          part.max.x-part.min.x>ROOM.x*2.2 || part.max.z-part.min.z>ROOM.z*2.2) continue
      solids.push({name,box:part,structural,type:g.type,color:o.material.color?.getHexString()})
    }
    // Transparent walls can support objects. Biased backing surfaces can
    // conceal them. Neither contributes a competing opaque depth sample.
    if (o.material.transparent) return
    opaque.push(o)
    if (g.type==='BoxGeometry' || g.type==='CylinderGeometry') blocks.push([g.boundingBox, m.clone().invert(),g])
    for (const part of fieldDetails.get(g)?.solids || []) blocks.push([part, m.clone().invert()])
    if (o.material.polygonOffset) return
    const len = idx ? idx.length : p.count
    triangles += len / 3
    for (let i = 0; i < len; i += 3) {
      const ix = idx ? idx[i] : i
      a.fromBufferAttribute(p, ix).applyMatrix4(m)
      b.fromBufferAttribute(p, idx ? idx[i+1] : i+1).applyMatrix4(m)
      c.fromBufferAttribute(p, idx ? idx[i+2] : i+2).applyMatrix4(m)
      const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z, ex=c.x-a.x, ey=c.y-a.y, ez=c.z-a.z
      const nx=dy*ez-dz*ey, ny=dz*ex-dx*ez, nz=dx*ey-dy*ex
      let axis, sign, h, u, v1
      if (Math.abs(ny) >= .001 && Math.abs(dy)+Math.abs(ey)<1e-5) {
        axis='y'; sign=Math.sign(ny); h=a.y; u='z'; v1='x'
      } else if (Math.abs(nx) >= .001 && Math.abs(dx)+Math.abs(ex)<1e-5) {
        axis='x'; sign=Math.sign(nx); h=a.x; u='y'; v1='z'
      } else if (Math.abs(nz) >= .001 && Math.abs(dz)+Math.abs(ez)<1e-5) {
        axis='z'; sign=Math.sign(nz); h=a.z; u='x'; v1='y'
      } else continue
      const key = axis + sign + ':' + round(h)
      let bucket = surfaces.get(key)
      if (!bucket) surfaces.set(key, bucket = [])
      const paint = v ? new THREE.Color().fromBufferAttribute(v,ix).getHexString() : o.material.color?.getHexString()
      const color = paint + (o.material.map && !v ? '@'+o.material.map.id : '')
      const points = sign>0 ? [[a[u],a[v1]],[b[u],b[v1]],[c[u],c[v1]]] : [[a[u],a[v1]],[c[u],c[v1]],[b[u],b[v1]]]
      bucket.push({figurine:figurineParts.has(o),min:Math.min(a[u],b[u],c[u]),max:Math.max(a[u],b[u],c[u]),lo:Math.min(a[v1],b[v1],c[v1]),hi:Math.max(a[v1],b[v1],c[v1]),points,source,name,color})
      faces++
    }
  }
  root.traverseVisible(o => {
    if (!o.isMesh) return
    if (o.isInstancedMesh) {
      const matrix = new THREE.Matrix4()
      for (let i=0; i<o.count; i++) {
        o.getMatrixAt(i, matrix)
        gather(o, matrix.premultiply(o.matrixWorld))
      }
    } else gather(o, o.matrixWorld)
  })

  // Convex clipping after the sweep, so adjacent edges and box corners are harmless.
  const sightline=new THREE.Raycaster(),point=new THREE.Vector3(),hits=[]
  function overlap(a,b,plane) {
    let poly = a.points
    for (let i=0; i<3; i++) {
      const [x,y]=b.points[i], [qx,qy]=b.points[(i+1)%3]
      const side = p => (qx-x)*(p[1]-y) - (qy-y)*(p[0]-x)
      const cut = []
      let l=poly[poly.length-1], d=side(l)
      for (const p of poly) {
        const e=side(p)
        if ((d<0)!==(e<0)) {
          const t=d/(d-e)
          cut.push([l[0]+(p[0]-l[0])*t, l[1]+(p[1]-l[1])*t])
        }
        if (e>=0) cut.push(p)
        l=p; d=e
      }
      if (cut.length<3) return 0
      poly=cut
    }
    let area=0
    for (let i=0; i<poly.length; i++) {
      const p=poly[i], q=poly[(i+1)%poly.length]
      area += p[0]*q[1] - p[1]*q[0]
    }
    if(area<.000002) return
    let u=0,v=0
    for(const p of poly){u+=p[0]; v+=p[1]}
    u/=poly.length; v/=poly.length
    const axis=plane[0], sign=plane[1]==='-'?-1:1, h=Number(plane.split(':')[1])
    if(axis==='x')point.set(h,u,v)
    if(axis==='y')point.set(v,h,u)
    if(axis==='z')point.set(u,v,h)
    const {origin}=sightline.ray
    origin.copy(point)
    origin[axis]+=.035*sign
    if(origin.y<.02||origin.y>ROOM.h||Math.abs(origin.x)>ROOM.x||Math.abs(origin.z)>ROOM.z)return
    return {area:area/2, at:point.toArray().map(round)}
  }
  function blocked(p) {
    const axis=p.plane[0], sign=p.plane[1]==='-'?-1:1
    const {origin,direction}=sightline.ray
    origin.fromArray(p.at)
    origin[axis]+=.001*sign
    for (const [box, inverse, g] of blocks) {
      if (!box.containsPoint(point.copy(origin).applyMatrix4(inverse))) continue
      if (g?.type==='CylinderGeometry') {
        const {radiusTop:r1, radiusBottom:r0, openEnded, thetaLength} = g.parameters
        if (openEnded || thetaLength<2*Math.PI || Math.hypot(point.x,point.z)> Math.min(r0,r1)*.95) continue
      }
      return true
    }
    origin[axis]+=.034*sign
    direction.set(0,0,0)
    direction[axis]=-sign
    sightline.far=.0345
    hits.length=0
    sightline.intersectObjects(opaque,false,hits)
    return hits.length>0
  }
  const pairs = new Map()
  for (const [plane, bucket] of surfaces) {
    bucket.sort((a,b) => a.min-b.min)
    for (let i=0; i<bucket.length; i++) {
      const a=bucket[i]
      for (let j=i+1; j<bucket.length && bucket[j].min<a.max-.00001; j++) {
        const b=bucket[j]
        if (a.hi<=b.lo+.00001 || b.hi<=a.lo+.00001 || a.color===b.color) continue
        const hit=overlap(a,b,plane)
        if (!hit) continue
        const {area,at}=hit
        const key = plane + ':' + [a.source+'-'+a.color,b.source+'-'+b.color].sort().join('/')
        let pair=pairs.get(key)
        if (!pair) pairs.set(key,pair={plane,joint:a.figurine&&b.figurine&&a.name===b.name,models:[a.name,b.name],colors:[a.color,b.color],
          at,area:0,maxArea:0})
        if (area>pair.maxArea) {pair.maxArea=area;pair.at=at}
        pair.area+=area
      }
    }
  }
  // 0.04 m² (a 20 cm square) is the blocker threshold. Smaller trim
  // overlaps from 0.01 m² and articulated limb joints stay inspectable.
  const conflicts = [], details = []
  for (const p of [...pairs.values()].sort((a,b)=>b.area-a.area)) {
    if (p.area<.01 || blocked(p)) continue
    p.area=round(p.area)
    delete p.maxArea
    if (p.area>=.04 && !p.joint) conflicts.push(p)
    else details.push(p)
  }

  // Support is transitive (drawer -> cabinet -> feet -> floor). Allow
  // attached objects on walls or above glass as long as the whole chain
  // meets the floor. This is an AABB proximity check, not a physics sim.
  const near = .05
  const open = [], loose = new Set()
  for (const s of solids) {
    if (s.box.min.y<=near) open.push(s)
    else loose.add(s)
  }
  while (open.length) {
    const s=open.pop()
    const padded=s.box.clone().expandByScalar(near)
    for (const other of loose) if (padded.intersectsBox(other.box)) {
      loose.delete(other)
      open.push(other)
    }
  }
  const unsupported = [], neighbours=solids.filter(t=>!loose.has(t))
  let checked=0
  for (const s of solids) {
    if (!s.structural) continue
    const {x,y,z}=s.box.getSize(new THREE.Vector3())
    if (Math.max(x*y,y*z,x*z)<.04) continue
    checked++
    if (!loose.has(s)) continue
    const gap = new THREE.Vector3(), pt = new THREE.Vector3()
    let min=s.box.min.y,nearest='floor'
    for(const t of neighbours) {
      gap.subVectors(t.box.min,s.box.max)
      gap.max(pt.subVectors(s.box.min,t.box.max))
      const d=Math.max(gap.x,gap.y,gap.z)
      if (d<min) { min=d;nearest=t.name }
    }
    unsupported.push({name:s.name,color:s.color,type:s.type,at:s.box.min.toArray().map(round),size:[x,y,z].map(round),nearest,gap:round(min)})
  }
  if (!fixture && (!faces || !checked || !root.visible)) throw Error('Empty map geometry: '+id)
  if (!fixture) {
    // WebGL adds merged decorations to the furniture before collision setup.
    // Rebuild the same layout with those details, including when running headless.
    const landings = SURFACES.length, blockers = MESH_COLLIDERS.length
    addFineProps(root,id)
    applyMap(id,null,true)
    if (SURFACES.length!==landings || MESH_COLLIDERS.length!==blockers)
      throw Error(id+' scenery changed landing faces or colliders')
  }
  return {id,meshes,triangles,faces,checked,conflicts,duplicates,unsupported,details}
}

main().catch(e => { console.error(e); process.exitCode = 1 })
