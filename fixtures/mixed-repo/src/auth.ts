import { current } from './session';

export function login(name: string): string {
  return `${name}:${current()}`;
}
