import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI Web IDE',
  description: 'Web IDE with Monaco Editor, an HTML preview, a Python interpreter, and AI assistance',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#1e1e1e] text-white overflow-hidden h-screen">{children}</body>
    </html>
  );
}
