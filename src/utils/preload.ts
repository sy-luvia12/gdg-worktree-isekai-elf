// 첫 화면에서 그림이 제각각 늦게 뜨지 않게, 그리기 전에 미리 받아 둔다.
// 시작 화면 그림을 먼저 받고(그동안 스플래시 유지), 나머지는 시작 화면을 보는 동안 받는다.
import 'expo-asset'; // Expo Go 등에서 require 한 그림의 주소를 정해 주는 설정이 여기서 켜짐
import { Image } from 'expo-image';
import { Image as RNImage } from 'react-native';

type Ctx = { keys: () => string[]; (key: string): number };
const modules = (ctx: Ctx) => ctx.keys().map((key) => ctx(key));

// expo-image 는 그림 주소를 캐시 키로 쓴다. 화면의 <Image source={require(...)}> 와 같은 주소(resolveAssetSource,
// expo-image 도 이걸로 주소를 정함)로 받아 둬야 화면에서 다시 받지 않는다.
// 예전처럼 따로 내려받은 파일 주소(localUri)로 받으면 키가 달라, 안드로이드에선 안쪽 화면에 들어간 뒤 큰 배경을 또 받느라 몇 초 비어 보였음.
async function load(mods: number[]) {
  const uris = mods.map((m) => RNImage.resolveAssetSource(m)?.uri).filter((uri): uri is string => !!uri);
  await Image.prefetch(uris, 'memory-disk');
}

// 못 받아도 앱은 열림. 그림만 늦게 뜸
const warn = (e: unknown) => console.warn('그림을 미리 받지 못함', e);

export const startReady: Promise<void> = load(modules(require.context('../../assets/images/dummy/start', false, /\.png$/))).catch(warn);
export const allReady: Promise<void> = startReady
  .then(() => load(modules(require.context('../../assets/images/dummy', true, /\.png$/))))
  .catch(warn);
