'use client';
import { useEffect, useRef } from 'react';
import { initializeDemo } from './demo';
import Wallet from './Wallet';
import GroupAccount from './GroupAccount';
export default function Home() {
  const container = useRef(null);
  useEffect(() => initializeDemo(container.current), []);
  return <><Wallet /><GroupAccount /><div id="app" ref={container} /></>;
}

