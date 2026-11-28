jest.mock("../../src/repositories/address.repository");
jest.mock("../../src/repositories/customer.repository");

import * as addressRepo from "../../src/repositories/address.repository";
import * as customerRepo from "../../src/repositories/customer.repository";
import * as addressService from "../../src/services/address.service";

const mockAddressRepo = addressRepo as jest.Mocked<typeof addressRepo>;
const mockCustomerRepo = customerRepo as jest.Mocked<typeof customerRepo>;

const CUSTOMER = { id: "customer-1", userId: "user-1" };
const INPUT = {
  label: "Home",
  formattedAddress: "12 Main Road, New Delhi",
  latitude: 28.6139,
  longitude: 77.209,
};

beforeEach(() => {
  mockCustomerRepo.findCustomerByUserId.mockResolvedValue(CUSTOMER as never);
  mockAddressRepo.countAddressesForCustomer.mockResolvedValue(0);
  mockAddressRepo.createAddress.mockResolvedValue({ id: "address-1", ...INPUT } as never);
  mockAddressRepo.createTemporaryAddress.mockResolvedValue({ id: "address-1", ...INPUT } as never);
});

describe("createAddress — three-address limit", () => {
  it("rejects a fourth address and does not write it", async () => {
    mockAddressRepo.countAddressesForCustomer.mockResolvedValue(3);

    await expect(addressService.createAddress("user-1", INPUT)).rejects.toMatchObject({
      statusCode: 400,
      message: "You can save at most 3 addresses.",
    });
    expect(mockAddressRepo.createAddress).not.toHaveBeenCalled();
  });

  it("allows a third address when the customer has two", async () => {
    mockAddressRepo.countAddressesForCustomer.mockResolvedValue(2);

    await addressService.createAddress("user-1", INPUT);

    expect(mockAddressRepo.createAddress).toHaveBeenCalledWith(expect.objectContaining({
      customerId: "customer-1",
      label: "Home",
      isDefault: false,
    }));
  });

  it("makes the first saved address the default", async () => {
    mockAddressRepo.countAddressesForCustomer.mockResolvedValue(0);

    await addressService.createAddress("user-1", INPUT);

    expect(mockAddressRepo.createAddress).toHaveBeenCalledWith(expect.objectContaining({ isDefault: true }));
  });

  it("routes map-selected delivery locations through the repository's first-address save policy", async () => {
    await addressService.createTemporaryAddress("user-1", INPUT);

    expect(mockAddressRepo.createTemporaryAddress).toHaveBeenCalledWith(expect.objectContaining({
      customerId: "customer-1",
      label: INPUT.label,
      latitude: INPUT.latitude,
    }));
  });

  it("does not allow deleting the customer's only saved address", async () => {
    mockAddressRepo.findAddressById.mockResolvedValue({ id: "address-1", customerId: CUSTOMER.id, isSaved: true, isDefault: true } as never);

    await expect(addressService.deleteAddress("user-1", "address-1")).rejects.toMatchObject({ statusCode: 409 });
    expect(mockAddressRepo.deleteAddressById).not.toHaveBeenCalled();
  });
});
