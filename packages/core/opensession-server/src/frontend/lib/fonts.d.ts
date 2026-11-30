// The bundler emits an imported font as a content-hashed file and hands the
// module its served URL.
declare module "*.woff2" {
  const url: string;
  export default url;
}
