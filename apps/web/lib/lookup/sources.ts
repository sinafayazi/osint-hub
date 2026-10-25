import "server-only";
import type { Source } from "./run";
import { domainRdap, domainDns, domainCerts, domainArchive, domainSite } from "./sources/domain";
import { ipOwner, ipGeo, ipPorts, ipRdns } from "./sources/ip";
import { usernameSources, usernameProfiles } from "./sources/username";
import { emailBasic, emailGravatar, emailBreaches } from "./sources/email";
import { phoneInfo } from "./sources/phone";
import { cryptoWallet } from "./sources/crypto";
import { nameSanctions, nameCompanies, cryptoSanctions } from "./sources/names";
import { telegramChannel } from "./sources/telegram";
import { placeAddress, placeWeather, placeSun, placeSatellite, placeEvents } from "./sources/place";
import { topicNews, topicTelegram, topicWiki, topicEvents } from "./sources/topic";
import { urlPage, urlArchive } from "./sources/url";
import { aircraftInfo, aircraftPhotos, shipInfo } from "./sources/vehicles";

export const SOURCES: Record<string, Source> = Object.fromEntries(
  [domainRdap, domainDns, domainCerts, domainArchive, domainSite, ipOwner, ipGeo, ipPorts, ipRdns,
    usernameProfiles, ...usernameSources, emailBasic, emailGravatar, emailBreaches,
    phoneInfo, cryptoWallet, cryptoSanctions, nameSanctions, nameCompanies, telegramChannel,
    placeAddress, placeWeather, placeSun, placeSatellite, placeEvents, topicNews, topicTelegram, topicWiki, topicEvents,
    urlPage, urlArchive, aircraftInfo, aircraftPhotos, shipInfo].map((s) => [s.id, s]));
