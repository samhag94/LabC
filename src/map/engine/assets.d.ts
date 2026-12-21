/** Font files are inlined as data URLs by the bundler. */
declare module '*.woff2' {
  const url: string;
  export default url;
}
