// A portrait dolly around the actual spawn. Each route starts facing -Z.
// Tune the first view for its landmarks, approach lane and nearby railings.
// [opening azimuth (degrees), elevation, radius, sweep during the title]
(() => {
  const shots = {
    home:        [-100,  .45, 1.58, 22],
    office2:     [ -69,  .76, 1.68, 26],
    park:        [  80,  .62, 1.75, 17],
    canyon:      [ -79, 1.06, 1.63, 25],
    yangmei:     [  64,  .51, 1.73, 22],
    market:      [  78,  .40, 1.74, 21],
    taipei:      [  69,  .42, 1.69, 22],
    harbor:      [  64,  .62, 1.75, 24],
    bunker:      [  75,  .73, 1.77, 18],
    chronocat:   [ -64,  .54, 1.77, 26],
    marvelhq:    [ -53, 1.10, 1.72, 12],
    marvelcity:  [  80,  .41, 1.76, 20],
    marvelspace: [ -74,  .54, 1.68, 23],
    vale:        [ -89,  .60, 1.54, 27],
    onepiece:    [  68,  .71, 1.75, 22],
    budokai:     [  66,  .63, 1.74, 24],
    sanctuary:   [ -98,  .78, 1.68, 24],
    hunter:      [  80,  .42, 1.59, 20],
    mugen:       [  71,  .64, 1.74, 19],
    infinity:    [  70,  .61, 1.72, 21]
  };
  function smooth(t){
    t=Math.max(0,Math.min(1,t));
    return t*t*(3-2*t);
  }
  let target;
  function shot(id,p,cam){
    if(p>=1||!Array.isArray(shots[id]))return cam;
    const [yaw,elevation,radius,sweep]=shots[id], pos=playerPos;
    const lead=smooth((p+.17)/.74),turn=smooth((p-.32)/.51),pull=smooth((p-.47)/.53);
    const angle=(yaw-Math.sign(yaw)*sweep*lead)*Math.PI/180*(1-turn);
    const dist=(radius+.18*(1-lead))*Math.max(1,.55/cam.aspect);
    // Blend the optical centres as well as the eye. Interpolating the angles
    // directly pulls the character off-screen when the two lenses are far apart.
    target??=new THREE.Vector3();
    target.set(0,0,-cam.position.distanceTo(pos)).applyQuaternion(cam.quaternion).add(cam.position);
    const approach=1-pull;
    cam.position.x+=(pos.x+dist*Math.sin(angle)-cam.position.x)*approach;
    cam.position.y+=(pos.y+elevation+.12*lead-cam.position.y)*approach;
    cam.position.z+=(pos.z+dist*Math.cos(angle)-cam.position.z)*approach;
    target.x+=(pos.x+.068-target.x)*approach;
    target.y+=(pos.y+.47-target.y)*approach;
    target.z+=(pos.z-.164-target.z)*approach;
    // Pull above the outer roofline before backing through it.
    if(id==="yangmei")cam.position.y+=2.1*4*pull*approach;
    cam.lookAt(target);
    cam.fov+=(57-cam.fov)*(1-pull);
    cam.updateProjectionMatrix();
    return cam;
  }
  window.IntroHero={shot};
})();
