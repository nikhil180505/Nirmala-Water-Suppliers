import { apiClient } from "./apiClient";
import type { Address, CreateAddressInput } from "@/types/address";

export const addressService = {
  getMine: () => apiClient.get<Address[]>("/api/addresses"),
  create: (input: CreateAddressInput) => apiClient.post<Address>("/api/addresses", input),
  createTemporary: (input: CreateAddressInput) => apiClient.post<Address>("/api/addresses/temporary", input),
};
