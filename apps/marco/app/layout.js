import './globals.css';
import { Fraunces, DM_Sans } from 'next/font/google';
import { WalletProvider } from './Wallet';
import Nav from './Nav';

export const metadata = { title: 'MARCO — In Marco We Trust', description: 'The currency of your friend group. Swap devnet SOL for MARCO and bet it on Oddex.' };
const display = Fraunces({ subsets: ['latin'], display: 'swap', variable: '--font-display' });
const body = DM_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-body' });
export default function RootLayout({ children }) {
  return <html lang="en" className={`${display.variable} ${body.variable}`}><body><WalletProvider><Nav />{children}</WalletProvider></body></html>;
}
