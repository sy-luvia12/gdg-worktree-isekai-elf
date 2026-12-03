// 첫 화면에서 그림이 제각각 늦게 뜨지 않게, 그리기 전에 미리 받아 둔다.
// 시작 화면 그림을 먼저 받고(그동안 스플래시 유지), 나머지는 시작 화면을 보는 동안 받는다.
import { Asset } from 'expo-asset';
import { Image } from 'expo-image';

type Ctx = { keys: () => string[]; (key: string): number };
const modules = (ctx: Ctx) => ctx.keys().map((key) => ctx(key));

async function load(mods: number[]) {
  const assets = await Asset.loadAsync(mods);
  await Image.prefetch(assets.map((a) => a.localUri ?? a.uri), 'memory-disk');
}

// 못 받아도 앱은 열림. 그림만 늦게 뜸
const warn = (e: unknown) => console.warn('그림을 미리 받지 못함', e);

export const startReady: Promise<void> = load(modules(require.context('../../assets/images/dummy/start', false, /\.png$/))).catch(warn);
export const allReady: Promise<void> = startReady
  .then(() => load(modules(require.context('../../assets/images/dummy', true, /\.png$/))))
  .catch(warn);
