"use client";
import { useEffect, useState } from "react";

export default function Wallet() {
  const [address, setAddress] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const provider = window.phantom?.solana;
    if (!provider) return;
    const changed = key => setAddress(key?.toString() || "");
    const disconnected = () => setAddress("");
    provider.on("accountChanged", changed);
    provider.on("disconnect", disconnected);
    return () => { provider.removeListener("accountChanged", changed); provider.removeListener("disconnect", disconnected); };
  }, []);
  async function toggle() {
    const provider = window.phantom?.solana;
    if (!provider?.isPhantom) { setMessage("Install the Phantom browser wallet to connect."); return; }
    try {
      setMessage("");
      if (address) { await provider.disconnect(); setAddress(""); }
      else { const result = await provider.connect(); setAddress(result.publicKey.toString()); }
    } catch { setMessage("Wallet connection was cancelled or failed."); }
  }
  return <div style={{padding:"12px", background:"#19271e", color:"white", textAlign:"center"}}><button type="button" onClick={toggle}>{address ? `Disconnect ${address.slice(0,4)}…${address.slice(-4)}` : "Connect Phantom"}</button><span> · Devnet intended. Set your wallet network to Devnet. No contracts configured. All exchange and betting activity remains simulated.</span><div role="status">{message}</div></div>;
}
