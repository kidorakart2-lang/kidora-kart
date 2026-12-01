import bcrypt from "bcrypt";

export const hashPassword = async (password: string): Promise<string> => {
  const salt = await bcrypt.genSalt(12);
  const hash = await bcrypt.hash(password, salt);
  return hash;
};

export const comparePassword = async (
  password: string,
  hash: string | null | undefined,
): Promise<boolean> => {
  if (!hash) return false;
  const isMatch = await bcrypt.compare(password, hash);
  return isMatch;
};
