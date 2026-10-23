import axios from "axios";
import { BASE_URL } from "./constant";

export const login = async (body) => {
  const response = await axios.post(`${BASE_URL}/api/v1/auth/login`, body, {
    withCredentials: true,
  });
  return response?.data;
};

export const loginLdap = async (body) => {
  const response = await axios.post(`${BASE_URL}/api/v1/auth/ldap`, body, {
    withCredentials: true,
  });
  return response?.data;
};

const assertNotSpgRole = (roleName) => {
  if (String(roleName || "").trim().toUpperCase() === "SPG") {
    throw new Error(
      "SPG bukan akun login. Buat data SPG di halaman SPG Reference.",
    );
  }
};

export const createNewUser = async (body) => {
  assertNotSpgRole(body.roleName);
  const response = await axios.post(
    `${BASE_URL}/api/v1/auth/createNewUser`,
    body,
    {
      withCredentials: true,
    }
  );
  return response.data;
};

export const getUserInfo = async () => {
  try {
    const response = await axios.get(`${BASE_URL}/api/v1/auth/getUserInfo`, {
      withCredentials: true,
    });
    return response.data; 
  } catch (error) {
    if (error?.response?.data?.code === "OUTLET_ACCESS_REVOKED") {
      throw error;
    }
    console.log(error);
    return false;
  }
};

export const getUserInfoComplete = async () => {
  const response = await axios.get(
    `${BASE_URL}/api/v1/auth/getUserInfoComplete`,
    { withCredentials: true },
  );
  return response.data;
};

export const getAllAccount = async () => {
  const response = await axios.get(`${BASE_URL}/api/v1/auth/getAllAccount`, {
    withCredentials: true,
  });
  return response.data;
};

export const updateUser = async (body) => {
  if (!body.roleName) {
    throw new Error("Role name diperlukan");
  }
  assertNotSpgRole(body.roleName);

  // Pastikan kodeKasir tersedia dan valid
  if (body.kodeKasir && body.kodeKasir.length !== 3) {
    throw new Error("Kode Kasir harus terdiri dari 3 karakter");
  }

  const response = await axios.put(`${BASE_URL}/api/v1/auth/updateUser`, body, {
    withCredentials: true,
  });
  return response.data;
};

export const getUserById = async (id) => {
  const response = await axios.get(
    `${BASE_URL}/api/v1/auth/getUserById/${id}`,
    {
      withCredentials: true,
    }
  );
  return response?.data;
};

export const logout = async () => {
  const response = await axios.delete(`${BASE_URL}/api/v1/auth/logout`, {
    withCredentials: true,
  });
  return response.data;
};

export const assignUserToOutlet = async (body) => {
  const response = await axios.post(`${BASE_URL}/api/v1/auth/assignUserToOutlet`, body, {
    withCredentials: true,
  });
  return response.data;
};

/** Apply Access Profile ke banyak user sekaligus */
export const applyAccessProfile = async (body) => {
  const response = await axios.post(
    `${BASE_URL}/api/v1/auth/applyAccessProfile`,
    body,
    { withCredentials: true },
  );
  return response.data;
};

/** Access Profile (IAM) — list profil deny-list reusable */
export const getRbacTemplates = async () => {
  const response = await axios.get(`${BASE_URL}/api/v1/rbac/templates`, {
    withCredentials: true,
  });
  return response.data;
};

export const createRbacTemplate = async (body) => {
  const response = await axios.post(`${BASE_URL}/api/v1/rbac/templates`, body, {
    withCredentials: true,
  });
  return response.data;
};

export const updateRbacTemplate = async (id, body) => {
  const response = await axios.put(
    `${BASE_URL}/api/v1/rbac/templates/${id}`,
    body,
    { withCredentials: true },
  );
  return response.data;
};

export const deleteRbacTemplate = async (id) => {
  const response = await axios.delete(
    `${BASE_URL}/api/v1/rbac/templates/${id}`,
    { withCredentials: true },
  );
  return response.data;
};