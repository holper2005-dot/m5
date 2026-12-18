// Furnishing of the house: furniture, appliances, wall decor, light fixtures, drawers and switches. Pure data (no DOM).
import { L, P, place, onWall, drawer, table, chair, sofa, bed, casework, wardrobe, shelfUnit, books, mug, bowl, vase, plant, candle, tvSet, picture, mirror, clock, radiator, plate,
  switchButton, windowFrame, curtains, bathtub, toilet, fridge, chandelier, pendant, fluorescent, sconce, tableLamp, floorLamp, rug } from './props.js';

export function buildDecor() {
  const B = [], containers = [], switches = [], lights = [], fixtures = [];
  const put = (parts, x, z, r = 0, y = 0) => B.push(...place(parts, x, z, r, y));
  const wall = (parts, n, x, z, y = 0) => B.push(...onWall(parts, n, x, z, y));
  const light = (id, room, fx, color, radius, extra = {}) => { B.push(...fx.stat); fixtures.push({ id, dyn: fx.dyn, c: fx.pos, r: 1.4 }); lights.push({ id, room, pos: fx.pos, color, radius, ...extra }); };
  const sw = (id, wx, z, n, y, on = false, knob = false) => {
    if (!knob) wall(plate('switch'), n, wx, z, y);
    const o = n === 'x+' ? 0.01 : n === 'x-' ? -0.01 : 0;
    const parts = knob ? onWall([L(-.012, -.015, 0, .012, .015, .022, 'brass')], n, 0, 0) : onWall(switchButton(), n, 0, 0);
    switches.push({ id, on, n, shape: (knob ? 'swknob:' : 'swbtn:') + n, pos: n[0] === 'x' ? [wx + o, y, z] : [wx, y, z + (n === 'z+' ? 0.01 : -0.01)], parts });
  };
  // a run of base cabinets along a wall: axis 'x' (back = wall z) or 'z' (back = wall x), front towards dir
  const run = (axis, back, dir, a0, a1, depth, bays, top = 'counter') => {
    const W = (p0, y0, b0, p1, y1, b1, mat, ex) => axis === 'x' ? L(p0, y0, back + dir * b0, p1, y1, back + dir * b1, mat, ex) : L(back + dir * b0, y0, p0, back + dir * b1, y1, p1, mat, ex);
    const o = [W(a0, .1, 0, a1, .86, depth, 'oak'), W(a0, .86, 0, a1, .9, depth + .03, top), W(a0, 0, .04, a1, .1, depth - .04, 'dark'), P(...(axis === 'x' ? [a0, 0, Math.min(back, back + dir * depth), a1, .9, Math.max(back, back + dir * depth)] : [Math.min(back, back + dir * depth), 0, a0, Math.max(back, back + dir * depth), .9, a1]))];
    for (const b of bays) {
      if (b.skip) continue;
      const m = (b.a0 + b.a1) / 2;
      o.push(W(b.a0 + .008, b.y0 ?? .12, depth, b.a1 - .008, b.y1 ?? .84, depth + .018, 'oak'));
      o.push(b.kind === 'drawer' ? W(m - .06, (b.y0 + b.y1) / 2 - .011, depth + .018, m + .06, (b.y0 + b.y1) / 2 + .011, depth + .042, 'chrome') : W(b.a1 - .06, ((b.y0 ?? .12) + (b.y1 ?? .84)) / 2 - .09, depth + .018, b.a1 - .045, ((b.y0 ?? .12) + (b.y1 ?? .84)) / 2 + .09, depth + .045, 'chrome'));
    }
    return { o, W };
  };
  // ================= HALL =================
  B.push(...place(rug(1.0, 7.5), .25, -.6));
  put(casework({ w: 1.0, d: .5, h: .9, fronts: [{ x0: -.5, x1: 0, y0: .14, y1: .58, kind: 'door' }, { x0: 0, x1: .5, y0: .14, y1: .58, kind: 'door' }, { x0: -.5, x1: 0, y0: .62, y1: .8, kind: 'drawer' }] }), 1.15, 3.7, 1);
  containers.push(drawer('cont.hall_cabinet', .9, 3.7, 1, { w: .45, y0: .62, y1: .8, depth: .35 }));
  put(vase(), 1.15, 3.7, 0, .9); put(candle(), 1.15, 3.4, 0, .9); wall(mirror(.6, .8), 'x-', 1.4, 3.7, 1.25);
  put(table(1.0, .4, .78), .25, -6.65); put(vase(), .0, -6.65, 0, .78); put(candle(), .55, -6.65, 0, .78); wall(mirror(.7, .9), 'z+', .25, -6.9, 1.2);
  wall([L(-.35, 1.65, 0, .35, 1.75, .03, 'oak'), L(-.3, 1.6, .03, -.28, 1.66, .1, 'brass'), L(0, 1.6, .03, .02, 1.66, .1, 'brass'), L(.28, 1.6, .03, .3, 1.66, .1, 'brass'), L(-.28, .9, .04, -.04, 1.62, .14, 'blanket'), L(.04, .95, .04, .28, 1.62, .12, 'dark')], 'x+', -.9, -3.0);
  wall(radiator(.9), 'x-', 1.4, -1.8); wall(picture(.5, .7, 'art2'), 'x-', 1.4, .5, 1.4); wall(picture(.8, .5, 'art1'), 'x+', -.9, -1.0, 1.5); wall(clock(), 'x+', -.9, -5.5, 1.7);
  wall(plate('socket'), 'x+', -.9, -.4, .3); wall(plate('socket'), 'x-', 1.4, -3.1, .3);
  light('light.hall', 'hall', pendant(.25, 0, .4), [1.0, .8, .55], 7.5, { switch: 'sw.hall' });
  sw('sw.hall', -.9, 3.6, 'x+', 1.3, true);
  // ================= LIVING ROOM =================
  put(sofa(2.5, .9), -7.45, 1.75, 3); put(sofa(.85, .85, 'blanket'), -2.8, 3.1, 1);
  B.push(...place(rug(3.0, 2.2), -4.6, 2.0)); put(table(1.2, .8, .43), -4.6, 2.0); put(books(3), -4.95, 1.85, 0, .43); put(candle(), -4.2, 2.2, 0, .43);
  put(casework({ w: 2.0, d: .5, h: .5, fronts: [{ x0: -1, x1: 0, y0: .1, y1: .45, kind: 'door' }, { x0: 0, x1: 1, y0: .1, y1: .45, kind: 'door' }], feet: .06 }), -4.5, 4.65, 2); put(tvSet(), -4.5, 4.7, 2, .5);
  put(shelfUnit(1.6, .4, 2.0, 5, 3), -2.6, -1.68); put(plant(), -1.65, 4.45); put(vase('pot'), -3.0, -1.7, 0, 2.0);
  wall(windowFrame(1.2, 1.1), 'z-', -6.9, 4.9, .9); wall(curtains(1.2, .12, 2.2), 'z-', -6.9, 4.9); wall(radiator(1.0), 'z-', -6.9, 4.9);
  wall(picture(.9, .6, 'art1'), 'x+', -7.9, 1.75, 1.5); wall(picture(.4, .5, 'art2'), 'x+', -7.9, 3.05, 1.4); wall(picture(.6, .8, 'art2'), 'x-', -1.1, .6, 1.3);
  wall(picture(.7, .5, 'art1'), 'z+', -7.0, -1.9, 1.4); wall(clock(), 'z+', -3.9, -1.9, 1.7); wall(plate('socket'), 'z-', -3.0, 4.9, .3); wall(plate('socket'), 'x-', -1.1, 1.4, .3);
  light('light.living', 'living', chandelier(-4.5, 1.5), [1.0, .72, .42], 7.0, { switch: 'sw.living' });
  sw('sw.living', -1.1, 3.3, 'x-', 1.3);
  const fl = floorLamp(-7.45, -.4); light('light.floorlamp', 'living', fl, [1.0, .75, .45], 4.5, { switch: 'sw.floorlamp' }); sw('sw.floorlamp', -7.32, -.4, 'x+', 1.0, false, true);
  // ================= KITCHEN =================
  const kn = run('x', -6.9, 1, -7.9, -3.0, .6, [
    { a0: -7.3, a1: -6.7, kind: 'door' }, { a0: -6.7, a1: -6.1, kind: 'door', y1: .52 }, { a0: -6.7, a1: -6.1, skip: true }, { a0: -6.1, a1: -5.65, kind: 'door' },
    { a0: -5.65, a1: -4.35, kind: 'door', y1: .48 }, { a0: -4.35, a1: -3.6, kind: 'door' }]);
  B.push(...kn.o); const W = kn.W;
  B.push(W(-3.55, .15, .6, -3.05, .78, .618, 'dark'), W(-3.5, .3, .618, -3.1, .65, .622, 'glass'), W(-3.55, .7, .62, -3.05, .73, .66, 'chrome'),                                  // oven
    W(-3.5, .9, .12, -3.37, .905, .25, 'dark'), W(-3.22, .9, .12, -3.09, .905, .25, 'dark'), W(-3.5, .9, .34, -3.37, .905, .47, 'dark'), W(-3.22, .9, .34, -3.09, .905, .47, 'dark'),   // hob
    W(-3.75, .98, 0, -2.95, 1.0, .45, 'chrome', { render: false }),
    W(-7.25, .9, .1, -6.75, .96, .5, 'metal'), W(-7.2, .955, .15, -6.8, .962, .45, 'dark'), W(-7.03, .9, .04, -6.99, 1.12, .08, 'chrome'), W(-7.03, 1.09, .04, -6.99, 1.12, .26, 'chrome'),      // sink + tap
    W(-7.9, .9, 0, -3.0, 1.15, .02, 'tile'), W(-7.9, 1.15, 0, -6.85, 1.5, .02, 'tile'), W(-5.55, 1.15, 0, -3.0, 1.5, .02, 'tile'),                                                          // backsplash
    W(-7.9, 1.45, 0, -7.0, 2.15, .34, 'oak'), W(-5.45, 1.45, 0, -3.85, 2.15, .34, 'oak'), W(-7.9, 1.45, .34, -7.45, 2.15, .358, 'oak'), W(-7.45, 1.45, .34, -7.0, 2.15, .358, 'oak'),
    W(-5.45, 1.45, .34, -4.65, 2.15, .358, 'oak'), W(-4.65, 1.45, .34, -3.85, 2.15, .358, 'oak'), W(-7.1, 1.7, .358, -7.085, 1.9, .385, 'chrome'), W(-4.7, 1.7, .358, -4.685, 1.9, .385, 'chrome'),
    W(-3.75, 1.5, .0, -3.15, 1.62, .45, 'metal'), W(-3.65, 1.62, 0, -3.25, 2.15, .3, 'metal'));                                                                                                // cooker hood
  containers.push(drawer('cont.kitchen_drawer', -5.0, -6.3, 0, { w: 1.2, y0: .5, y1: .82, depth: .4 }), drawer('cont.kitchen_drawer2', -6.4, -6.3, 0, { w: .56, y0: .55, y1: .82, depth: .35 }));
  const kw = run('z', -7.9, 1, -6.3, -2.1, .6, [-6.3, -5.4, -4.5, -3.6, -2.7].map((a, i, ar) => ({ a0: a, a1: ar[i + 1] ?? -2.1, kind: i % 2 ? 'drawer' : 'door', y0: i % 2 ? .5 : .12, y1: i % 2 ? .84 : .84 })));
  B.push(...kw.o);
  B.push(kw.W(-6.3, .9, 0, -2.1, 1.5, .02, 'tile'), kw.W(-6.0, .9, .05, -5.4, 1.2, .5, 'enamel'), kw.W(-6.0, 1.0, .5, -5.45, 1.15, .52, 'glass'), kw.W(-4.6, .9, .1, -4.3, 1.0, .3, 'chrome'), kw.W(-3.9, .9, .12, -3.6, .98, .32, 'chrome'), kw.W(-3.5, .9, .1, -3.38, 1.02, .22, 'paint'));
  put(fridge(), -1.65, -6.45, 0); put([L(-.14, 0, -.14, .14, .5, .14, 'dark'), L(-.15, .5, -.15, .15, .54, .15, 'metal'), P(-.14, 0, -.14, .14, .54, .14)], -2.45, -6.6);
  put(table(1.6, 1.0, .77), -4.7, -4.4); put(bowl(), -4.7, -4.4, 0, .77); put(mug(), -4.2, -4.2, 0, .77); put([L(-.14, 0, -.1, .14, .008, .1, 'paper')], -5.2, -4.5, 0, .77);
  put(chair(), -5.95, -4.4, 3); put(chair(), -3.45, -4.4, 1); put(chair(), -4.7, -3.45, 2);
  wall(windowFrame(1.2, .8), 'z+', -6.2, -6.9, 1.2); wall(clock(), 'x+', -7.9, -2.6, 1.7); wall(picture(.5, .5, 'art1'), 'x-', -1.1, -3.0, 1.5);
  wall(plate('socket'), 'z+', -4.0, -6.9, 1.05); wall(plate('socket'), 'z+', -7.5, -6.9, 1.05);
  light('light.kitchen', 'kitchen', fluorescent(-4.5, -4.5, 1.2), [.8, .9, 1.0], 7.0, { switch: 'sw.kitchen', flicker: true });
  sw('sw.kitchen', -1.1, -3.5, 'x-', 1.3);
  // ================= BEDROOM =================
  put(bed(2.0, 1.9), 6.95, 2.0, 1); B.push(...place(rug(2.4, 1.6), 4.6, 2.0));
  put(casework({ w: .6, d: .6, h: .55, fronts: [{ x0: -.3, x1: .3, y0: .1, y1: .26, kind: 'drawer' }], feet: .06, over: .015 }), 7.6, .5, 1);
  containers.push(drawer('cont.nightstand', 7.3, .5, 1, { w: .5, y0: .3, y1: .44, depth: .3 }));
  put([L(-.05, 0, -.035, .05, .08, .035, 'dark'), L(-.04, .01, .035, .04, .07, .038, 'clockface', { fit: true })], 7.6, .76, 1, .55);
  const bl = tableLamp(7.6, .5, .55); light('light.bedlamp', 'bedroom', bl, [1.0, .72, .45], 4.0, { switch: 'sw.bedlamp' }); sw('sw.bedlamp', 7.585, .5, 'x-', .72, false, true);
  put(casework({ w: .6, d: .6, h: .55, fronts: [{ x0: -.3, x1: .3, y0: .1, y1: .26, kind: 'drawer' }, { x0: -.3, x1: .3, y0: .3, y1: .44, kind: 'drawer' }], feet: .06, over: .015 }), 7.6, 3.5, 1); put(books(4, 'book3'), 7.6, 3.5, 0, .55); put(candle(), 7.6, 3.75, 0, .55);
  put(wardrobe(1.4, .6), 1.9, 4.1, 3);
  put(casework({ w: 1.4, d: .5, h: .85, fronts: [{ x0: -.7, x1: .7, y0: .12, y1: .34, kind: 'drawer' }, { x0: -.7, x1: .7, y0: .37, y1: .58, kind: 'drawer' }] }), 3.7, -1.65, 0);
  containers.push(drawer('cont.dresser', 3.7, -1.4, 0, { w: 1.3, y0: .61, y1: .8, depth: .4 }));
  wall(mirror(.9, .8), 'z+', 3.7, -1.9, 1.05); put([L(-.1, 0, -.06, .1, .07, .06, 'oak'), L(-.1, .07, -.06, .1, .09, .06, 'brass')], 3.3, -1.7, 0, .85); put(vase(), 4.1, -1.7, 0, .85); put([L(-.02, 0, -.02, .02, .1, .02, 'glass'), L(-.012, .1, -.012, .012, .13, .012, 'brass')], 3.65, -1.55, 0, .85);
  put(table(1.1, .5, .75), 6.3, 4.6, 2); put(books(5), 6.0, 4.6, 0, .75); put(mug(), 6.6, 4.55, 0, .75); put(chair('oak', 'blanket'), 6.3, 3.95, 0);
  wall(windowFrame(1.4, 1.1), 'z-', 3.9, 4.9, .9); wall(curtains(1.4, .12, 2.2), 'z-', 3.9, 4.9); wall(radiator(1.1), 'z-', 3.9, 4.9);
  wall(picture(.9, .6, 'art1'), 'x-', 7.9, 2.0, 1.5); wall(picture(.5, .7, 'art2'), 'z+', 5.2, -1.9, 1.3); wall(clock(), 'x+', 1.6, -.8, 1.7);
  wall(plate('socket'), 'x+', 1.6, 3.0, .3); wall(plate('socket'), 'z+', 5.5, -1.9, .3);
  light('light.bedroom', 'bedroom', pendant(5.0, 1.5, .5), [1.0, .7, .45], 7.5, { switch: 'sw.bedroom' });
  sw('sw.bedroom', 1.6, 1.2, 'x+', 1.3);
  // ================= BATHROOM =================
  put(bathtub(1.7, .75), 2.45, -6.525); put([L(1.6, 1.85, -6.2, 3.3, 1.87, -6.18, 'chrome'), L(1.62, .95, -6.2, 2.35, 1.85, -6.16, 'cloth')], 0, 0);
  wall(windowFrame(.9, .7), 'z+', 2.45, -6.9, 1.35);
  put(casework({ w: 1.2, d: .5, h: .85, mat: 'oak', top: 'enamel', fronts: [{ x0: -.58, x1: -.02, y0: .55, y1: .78, kind: 'drawer' }, { x0: -.58, x1: -.02, y0: .12, y1: .52, kind: 'door' }, { x0: .02, x1: .58, y0: .12, y1: .52, kind: 'door' }] }), 4.5, -6.65, 0);
  containers.push(drawer('cont.vanity', 4.8, -6.4, 0, { w: .5, y0: .55, y1: .74, depth: .3 }));
  put([L(-.2, 0, -.17, .2, .06, .17, 'enamel'), L(-.16, .056, -.13, .16, .062, .13, 'dark'), L(-.012, .06, -.2, .012, .22, -.18, 'chrome'), L(-.012, .2, -.2, .012, .22, -.08, 'chrome')], 4.2, -6.65, 0, .85);
  wall(mirror(.9, .7), 'z+', 4.5, -6.9, 1.25);
  put(toilet(), 5.05, -3.6, 1); wall(radiator(.6), 'x+', 1.6, -2.85);
  B.push(...place(rug(.7, .5), 2.6, -5.6)); put([L(-.2, 0, -.15, .2, .55, .15, 'wood'), L(-.21, .55, -.16, .21, .6, .16, 'oak'), P(-.2, 0, -.15, .2, .6, .15)], 2.0, -2.85);
  wall([L(-.3, 0, 0, .3, .03, .05, 'chrome'), L(-.28, -.5, 0, .28, 0, .06, 'cloth'), L(-.28, .03, 0, .28, .05, .12, 'cloth', { render: false })], 'x-', 5.4, -4.6, 1.3);
  B.push(L(1.6, 0, -6.9, 5.4, 1.4, -6.88, 'tile'), L(5.38, 0, -6.9, 5.4, 1.4, -2.1, 'tile'), L(1.6, 0, -6.9, 1.62, 1.4, -4.962, 'tile'), L(1.6, 0, -4.038, 1.62, 1.4, -2.1, 'tile'));
  wall(plate('socket'), 'z+', 5.1, -6.9, .3);
  light('light.bathroom', 'bathroom', sconce(3.6, -6.9, 'z+', 1.7), [.75, .9, 1.0], 6.0, { switch: 'sw.bathroom' });
  sw('sw.bathroom', 1.6, -3.6, 'x+', 1.3);
  // ================= STORAGE =================
  put(shelfUnit(2.8, .4, 1.9, 4, 9), 7.68, -5.4, 1);
  put([L(-.45, 0, -.4, .45, .5, .4, 'wood'), L(-.46, .5, -.41, .46, .55, .41, 'oak'), L(-.46, 0, -.41, -.4, .55, -.35, 'oak'), L(.4, 0, -.41, .46, .55, -.35, 'oak'), L(-.46, 0, .35, -.4, .55, .41, 'oak'), L(.4, 0, .35, .46, .55, .41, 'oak'), P(-.45, 0, -.4, .45, .55, .4)], 6.55, -6.4);
  containers.push(drawer('cont.storage_crate', 6.55, -6.0, 0, { w: .7, y0: .2, y1: .32, depth: .4 }));
  put([L(-.1, 0, -.1, .1, .2, .1, 'metal'), L(-.11, .2, -.11, .11, .215, .11, 'chrome'), L(-.1, .215, -.1, .1, .4, .1, 'metal'), P(-.11, 0, -.11, .11, .42, .11)], 5.9, -6.5);
  put(chair('wood', 'dark'), 6.0, -3.3, 1); put([L(-.25, 0, -.2, .25, .5, .2, 'door'), L(-.22, .5, -.17, .22, .95, .17, 'door'), P(-.25, 0, -.2, .25, .95, .2)], 7.4, -2.6);
  put([L(-.015, 0, -.015, .015, 1.45, .015, 'wood'), L(-.1, 0, -.045, .1, .12, .045, 'dark')], 5.75, -3.0);
  return { boxes: B, containers, switches, lights, fixtures };
}
