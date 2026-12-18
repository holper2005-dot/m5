// Desktop controls (used for development / testing): WASD, Shift, C, E, F, mouse look.
// hooks: { onUse() -> true if the press was consumed by a menu, onBag(), onEscape() }
export function bindKeyboard(input, canvas, onCrouchChange, hooks = {}) {
  const down = new Set();
  const refresh = () => {
    input.kb.z = (down.has('KeyW') || down.has('ArrowUp') ? 1 : 0) - (down.has('KeyS') || down.has('ArrowDown') ? 1 : 0);
    input.kb.x = (down.has('KeyD') || down.has('ArrowRight') ? 1 : 0) - (down.has('KeyA') || down.has('ArrowLeft') ? 1 : 0);
    input.sprintKey = down.has('ShiftLeft') || down.has('ShiftRight');
  };
  addEventListener('keydown', e => {
    if (e.repeat) return;
    down.add(e.code);
    if (e.code === 'KeyC') { input.crouch = !input.crouch; onCrouchChange && onCrouchChange(input.crouch); }
    if (e.code === 'KeyE') { if (!(hooks.onUse && hooks.onUse())) input.interactPulse = true; }
    if (e.code === 'KeyI' && hooks.onBag) hooks.onBag();
    if (e.code === 'Escape' && hooks.onEscape) hooks.onEscape();
    if (e.code === 'KeyF') input.flashPulse = true;
    refresh();
  });
  addEventListener('keyup', e => { down.delete(e.code); refresh(); });
  addEventListener('blur', () => { down.clear(); refresh(); });
  canvas.addEventListener('click', () => { if (canvas.requestPointerLock && !('ontouchstart' in window)) canvas.requestPointerLock(); });
  addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) input.addLook(e.movementX, e.movementY, 0.0022); });
}
