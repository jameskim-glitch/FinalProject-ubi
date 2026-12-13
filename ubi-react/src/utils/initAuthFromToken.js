import { jwtDecode } from "jwt-decode";
import useAuthStore from "../stores/useAuthStore";
import { extractRegionFromTaddress } from "./extractRegionFromTaddress";

export function initAuthFromToken() {
  const token = useAuthStore.getState().token;

  if (!token) return;

  try {
    const decoded = jwtDecode(token);

    const {
      memberName,
      memberNo,
      memberStandard,
      memberNickname,
      memberImg,
      authority,
      role,
      address,
      regionCity,
      regionDistrict,
      taddress, // ✅ 새로 추가
    } = decoded;

    const { city: tempRegionCity, district: tempRegionDistrict } =
      extractRegionFromTaddress(taddress); // ✅ 파싱

    useAuthStore.getState().setAuth({
      token,
      memberName,
      memberNo,
      memberStandard,
      memberNickname,
      memberImg,
      authority,
      role,
      address,
      regionCity,
      regionDistrict,
      tempRegionCity,
      tempRegionDistrict,
    });

  } catch (e) {
    console.error("❌ 토큰 디코딩 실패:", e);
  }
}
