import axios from "axios";
import { create } from "zustand";
import { createBenefitState } from "../hook/welfareService/benefitData.js";

const useBenefitStore = create(
  createBenefitState(async (url) => {
    const { data } = await axios.get(url, { timeout: 20000 });
    return data;
  })
);

export default useBenefitStore;
