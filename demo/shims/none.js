// Email, DNS and outside connections do not exist in the test version.
const off = () => { throw new Error("Not in the test version"); };
export const createTransport = off, request = off, get = off, isIP = () => 0, lookup = off, resolve = off, Resolver = class { resolveCname = async () => off(); resolve4 = async () => off(); resolveTxt = async () => off(); setServers() {} cancel() {} }, domainToUnicode = (s) => s, domainToASCII = (s) => s, Agent = class {};
export const promises = { Resolver, lookup: async () => off(), resolve4: async () => off(), resolveCname: async () => off(), resolveTxt: async () => off() };
export class BlockList { addSubnet() {} addAddress() {} check() { return true; } }
export default { BlockList, createTransport, request, get, isIP, lookup, resolve, Resolver, promises };
