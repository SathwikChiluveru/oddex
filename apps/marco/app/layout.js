import './globals.css';
import { WalletProvider } from './Wallet';
import Nav from './Nav';

export const metadata = { title: 'MARCO — In Marco We Trust', description: 'The currency of your friend group. Swap devnet SOL for MARCO and bet it on Oddex.' };
export default function RootLayout({ children }) {
  return <html lang="en"><body><WalletProvider><Nav />{children}</WalletProvider></body></html>;
}
