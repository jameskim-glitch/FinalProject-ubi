import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import useLocalBenefitData from "../hook/welfareService/useLocalBenefitData";
import useSelectedRegionStore from "../hook/welfarefacility/useSelectedRegionStore";
import useAuthStore from "../stores/useAuthStore";
import Explorer from "../explorer/Explorer";
import { regionKey, shapeRegions } from "../explorer/regions";
import CrimeSafetyMap from "./PublicDataMap";

let shapes;
function loadRegions() {
  if (!shapes) {
    shapes = fetch("/TL_SCCO_SIG_KDJ.json")
      .then(response => {
        if (!response.ok) throw new Error("행정구역 조회 실패");
        return response.json();
      }).then(shapeRegions).catch(error => { shapes = null; throw error; });
  }
  return shapes;
}

export default function WelfareMap() {
  const { data, loading, failedSources, retry } = useLocalBenefitData();
  const { selectedCity, selectedDistrict, setRegion } = useSelectedRegionStore();
  const { token, address, memberStandard, regionCity, regionDistrict } = useAuthStore();
  const [regions, setRegions] = useState([]);
  const [geoError, setGeoError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const home = regionCity ? [regionCity, regionDistrict].filter(Boolean).join(" ")
    : address?.split("^^^")[1] || address;
  const initialRegion = regionKey(selectedCity ?
    [selectedCity, selectedDistrict].filter(Boolean).join(" ") : token && home || "서울특별시 종로구");

  useEffect(() => {
    let alive = true;
    setGeoError(false);
    loadRegions().then(list => { if (alive) setRegions(list); })
      .catch(() => { if (alive) setGeoError(true); });
    return () => { alive = false; };
  }, [attempt]);

  return <Explorer data={data} regions={regions} geoError={geoError} retryGeo={() => setAttempt(n => n+1)}
    initialRegion={initialRegion} standard={token ? memberStandard : null}
    onRegion={key => { const [city, district = ""] = key.split(" "); setRegion(city, district); }}
    initialSearch={location.state?.explorer}
    openFull={(item, explorer) => {
      navigate(location.pathname + location.search, { replace: true, state: { ...location.state, explorer } });
      navigate("/welfareService/detail", { state: { data: item } });
    }}
    loading={loading} failed={failedSources.includes("bokjiro")} retry={retry} SafetyMap={CrimeSafetyMap}/>;
}
