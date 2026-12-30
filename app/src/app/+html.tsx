import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

// Wraps every exported web route, and runs only in Node. Exists so the export links a
// manifest: Expo Router emits none, and the Home Screen install is the only way onto an
// iPhone without a paid Apple Developer account.
export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />

        <link rel="manifest" href="/manifest.json" />
        {/* iOS ignores the manifest's icon array and reads only this. */}
        <link rel="apple-touch-icon" href="/icon-180.png" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Under Score" />
        {/* A manifest carries one theme colour, and the app follows the device scheme. */}
        <meta name="theme-color" content="#FDEFE0" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#1F0F2A" media="(prefers-color-scheme: dark)" />

        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
