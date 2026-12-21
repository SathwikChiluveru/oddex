'use client';
import { useEffect, useRef } from 'react';
import { initializeDemo } from './demo';
import Wallet from './Wallet';
import DevnetMarkets from './DevnetMarkets';
import GroupAccount from './GroupAccount';
export default function Home() {
  const container = useRef(null);
  useEffect(() => initializeDemo(container.current), []);
  return <><Wallet /><DevnetMarkets /><GroupAccount /><div id="app" ref={container} /></>;
}

