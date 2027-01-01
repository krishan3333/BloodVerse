import { login } from './auth';
import { format } from '@/util/format';
import { useState } from 'react';
import { gone } from './missing';
import { lost } from '@/nowhere';
import './styles.css';

export class App {
  constructor(private name: string) {}
  start() {
    return format(login(this.name));
  }
}

export const load = async (page: string) => {
  await import('./util/format');
  return import(`./pages/${page}`);
};

export { useState, gone, lost };
