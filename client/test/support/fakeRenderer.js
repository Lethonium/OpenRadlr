/**
 * A stand-in for Three's WebGLRenderer that records what it is asked to do,
 * so the adapter and the engine can be tested without WebGL.
 * @returns {object} the fake; `calls` holds what it saw
 */
export function fakeRenderer() {
  const calls = { clears: [], renders: [], viewports: [], scissors: [], targets: [], renderTargets: [], targetViewports: [], sizes: [], disposed: 0, cameras: [], scenes: [] };
  const state = { scissorTest: false, scissor: null, viewport: null, target: null };
  /** Each compiled material's shader state: ready once the test's `compileAsync` stub has resolved. */
  const shaders = new Map();
  return {
    calls,
    /**
     * Three's `compile`: returns the materials under `root`. A test stubs `compileAsync(root, camera, targetScene)`
     * to see what is compiled and to say (by resolving) when those shaders are ready.
     */
    compile(root, camera, targetScene = null) {
      const materials = new Set();
      root.traverse((object) => [object.material].flat().forEach((material) => material && materials.add(material)));
      if (typeof this.compileAsync === "function") {
        const state = { ready: false };
        Promise.resolve(this.compileAsync(root, camera, targetScene)).then(() => (state.ready = true));
        for (const material of materials) shaders.set(material, state);
      }
      return materials;
    },
    properties: {
      get: (material) => ({ currentProgram: shaders.has(material) ? { isReady: () => shaders.get(material).ready } : undefined }),
    },
    autoClear: true,
    shadowMap: { enabled: false, type: 0 },
    toneMapping: 0,
    toneMappingExposure: 1,
    setPixelRatio() {},
    setSize(width, height) {
      calls.sizes.push([width, height]);
    },
    setClearColor(color, alpha = 1) {
      state.clearColor = color;
      state.clearAlpha = alpha;
    },
    getClearColor(target) {
      return target?.set ? target.set(state.clearColor ?? 0) : state.clearColor;
    },
    getClearAlpha() {
      return state.clearAlpha ?? 1;
    },
    getRenderTarget() {
      return state.target;
    },
    setRenderTarget(target) {
      state.target = target;
      calls.targets.push(target);
    },
    setViewport(x, y, width, height) {
      state.viewport = [x, y, width, height];
      calls.viewports.push(state.viewport);
    },
    setScissor(x, y, width, height) {
      state.scissor = [x, y, width, height];
      calls.scissors.push(state.scissor);
    },
    setScissorTest(on) {
      state.scissorTest = on;
    },
    clear() {
      calls.clears.push({ scissorTest: state.scissorTest, scissor: state.scissor, viewport: state.viewport, target: state.target });
    },
    render(scene, camera) {
      calls.renders.push(scene.children.map((child) => child.name));
      calls.renderTargets.push(state.target);
      // A render target carries its own viewport: what it was when this render ran.
      calls.targetViewports.push(state.target?.viewport ? state.target.viewport.toArray() : null);
      calls.scenes.push(scene);
      calls.cameras.push(camera);
    },
    dispose() {
      calls.disposed += 1;
    },
  };
}
