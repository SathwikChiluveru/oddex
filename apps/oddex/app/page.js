'use client';
import { useEffect, useRef } from 'react';
import { initializeDemo } from './demo';
export default function Home() {
  const container = useRef(null);
  useEffect(() => initializeDemo(container.current), []);
  return <div id="app" ref={container} />;
}
