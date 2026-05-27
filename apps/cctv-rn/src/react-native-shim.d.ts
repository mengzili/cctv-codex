declare module "react" {
  export type ReactNode = unknown;
  export function createElement(type: unknown, props?: unknown, ...children: unknown[]): unknown;
  export function useEffect(effect: () => void | (() => void), deps?: unknown[]): void;
  export function useMemo<T>(factory: () => T, deps: unknown[]): T;
  export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, (action: A) => void];
  export function useState<T>(initialState: T | (() => T)): [T, (next: T | ((current: T) => T)) => void];
  const React: {
    createElement: typeof createElement;
  };
  export default React;
}

declare module "react-native" {
  export const AppRegistry: {
    registerComponent(name: string, getComponent: () => unknown): void;
  };
  export const Pressable: unknown;
  export const ScrollView: unknown;
  export const StyleSheet: {
    create<T extends Record<string, unknown>>(styles: T): T;
  };
  export const Text: unknown;
  export const View: unknown;
  export function useWindowDimensions(): {
    width: number;
    height: number;
    scale: number;
    fontScale: number;
  };
}
