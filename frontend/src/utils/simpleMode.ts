import { usePlatform } from "../context/PlatformContext";

/** El modo simple solo se activa cuando la configuración publicada lo declara explícitamente. */
export function useSimpleMode(): boolean {
  const { config } = usePlatform();
  return config.sections.modules_features?.simple_mode === true;
}
