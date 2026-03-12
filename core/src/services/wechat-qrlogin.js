/**
 * WeChat QR Code Login Service
 * API Base: http://124.220.165.181:8059
 * For QQ Farm WeChat Mini Program Login
 */
const axios = require('axios');
const QRCode = require('qrcode');
const http = require('http');

const API_BASE_URL = 'http://124.220.165.181:8059';
const WECHAT_APP_ID = 'wx5306c5978fdb76e4';

// Create axios instance with custom http agent to handle keep-alive
const httpAgent = new http.Agent({
    keepAlive: true,
    keepAliveMsecs: 1000,
    maxSockets: 10
});

const axiosInstance = axios.create({
    httpAgent,
    timeout: 30000,
    validateStatus: (status) => status < 500 // Don't throw for 4xx errors
});

class WeChatQRLoginSession {
    static unwrapResponse(responseData) {
        if (!responseData || typeof responseData !== 'object') {
            return {
                rawCode: undefined,
                ok: false,
                msg: '',
                data: responseData,
            };
        }

        const rawCode = responseData.code ?? responseData.Code;
        const msg = responseData.msg ?? responseData.message ?? responseData.Message ?? '';
        const data = responseData.data ?? responseData.Data ?? responseData;
        const ok = rawCode === undefined || rawCode === 0 || rawCode === 1 || rawCode === 200;

        return { rawCode, ok, msg, data };
    }

    /**
     * Request a new QR code for WeChat login
     * @returns {Promise<{code: string, image: string, url: string}>}
     */
    static async requestQRCode() {
        try {
            const response = await axiosInstance.post(`${API_BASE_URL}/api/Login/LoginGetQRCar`, {
                DeviceID: '',
                DeviceName: '',
                Proxy: {
                    ProxyIp: '',
                    ProxyPassword: '',
                    ProxyUser: '',
                },
            }, {
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                }
            });

            // Log full response for debugging
            console.log('[WeChat QR] API Response:', JSON.stringify(response.data, null, 2));

            // Handle different response formats
            // Some APIs return { code, data, msg } while others might return data directly
            const { rawCode, ok, msg, data } = this.unwrapResponse(response.data);

            if (!ok) {
                throw new Error(`API Error: ${msg || 'Unknown error'} (code: ${rawCode})`);
            }

            if (!data) {
                throw new Error('API Error: No data in response');
            }

            // Extract fields - handle both nested and flat structures
            const qrUrl = data.qrUrl || data.qrurl || data.url || data.QrUrl;
            const uuid = data.uuid || data.UUID || data.Uuid || data.id;
            const qrImage = data.qrBase64 || data.QrBase64 || data.image || '';

            if (!uuid) {
                throw new Error(`Invalid QR code response: missing uuid. Response: ${JSON.stringify(data)}`);
            }

            if (!qrUrl && !qrImage) {
                throw new Error(`Invalid QR code response: missing qrUrl/qrBase64. Response: ${JSON.stringify(data)}`);
            }

            const image = qrImage || await QRCode.toDataURL(qrUrl, {
                width: 300,
                margin: 1,
                errorCorrectionLevel: 'M',
            });

            return {
                code: uuid, // Use uuid as the code for tracking
                image,
                url: qrUrl || ''
            };
        } catch (error) {
            console.error('[WeChat QR] Request Error:', error.message);
            if (error.response) {
                console.error('[WeChat QR] Response status:', error.response.status);
                console.error('[WeChat QR] Response data:', JSON.stringify(error.response.data, null, 2));
            }
            throw error;
        }
    }

    /**
     * Query the scan status of a QR code
     * @param {string} uuid - The UUID from requestQRCode
     * @returns {Promise<{status: string, userName?: string, nickName?: string, msg?: string}>}
     */
    static async queryStatus(uuid) {
        try {
            const response = await axiosInstance.post(
                `${API_BASE_URL}/api/Login/LoginCheckQR?uuid=${encodeURIComponent(uuid)}`,
                {},
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json'
                    }
                }
            );

            // Log full response for debugging
            console.log('[WeChat QR] Check QR Response:', JSON.stringify(response.data, null, 2));

            // Handle different response formats
            const { rawCode, ok, msg, data } = this.unwrapResponse(response.data);

            if (!ok) {
                return { status: 'Error', msg: `API error: ${msg || `code ${rawCode}`}` };
            }

            if (!data) {
                return { status: 'Wait' };
            }

            const acctSectResp = data.acctSectResp || data.AcctSectResp;
            if (acctSectResp && typeof acctSectResp === 'object') {
                return {
                    status: 'OK',
                    userName: acctSectResp.userName || acctSectResp.UserName || '',
                    nickName: acctSectResp.nickName || acctSectResp.NickName || '',
                };
            }

            // Extract fields with fallbacks for different naming conventions
            const status = data.status || data.Status;
            const userName = data.userName || data.UserName || data.username || data.wxId || data.wxid;
            const nickName = data.nickName || data.NickName || data.nickname || data.nick;

            // Map status codes
            // Wait = still waiting for scan
            // OK = successfully scanned and confirmed
            // Used = QR code expired or used
            // Error = error occurred
            switch (status) {
                case 'Wait':
                case 'wait':
                case 0:
                    return { status: 'Wait' };
                case 'OK':
                case 'ok':
                case 1:
                    return {
                        status: 'OK',
                        userName: userName || '',
                        nickName: nickName || ''
                    };
                case 'Used':
                case 'used':
                case 2:
                    return { status: 'Used' };
                case 'Error':
                case 'error':
                case -1:
                    return { status: 'Error', msg: msg || 'QR code error' };
                default:
                    // If status is not recognized but we have userName, assume success
                    if (userName) {
                        return {
                            status: 'OK',
                            userName: userName || '',
                            nickName: nickName || ''
                        };
                    }
                    return { status: 'Wait' };
            }
        } catch (error) {
            console.error('[WeChat QR] Check Error:', error.message);
            if (error.response) {
                console.error('[WeChat QR] Response status:', error.response.status);
                console.error('[WeChat QR] Response data:', JSON.stringify(error.response.data, null, 2));
            }
            throw error;
        }
    }

    /**
     * Get auth code after successful scan
     * @param {string} wxId - The WeChat ID (userName from queryStatus)
     * @returns {Promise<string>} - The auth code
     */
    static async getAuthCode(wxId) {
        try {
            const response = await axiosInstance.post(
                `${API_BASE_URL}/api/Wxapp/JSLogin`,
                {
                    Appid: WECHAT_APP_ID,
                    Wxid: wxId
                },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json'
                    }
                }
            );

            // Log full response for debugging
            console.log('[WeChat QR] JSLogin Response:', JSON.stringify(response.data, null, 2));

            // Handle different response formats
            const { rawCode, ok, data } = this.unwrapResponse(response.data);

            if (!ok) {
                console.error('[WeChat QR] Get Auth Code Error: Invalid response code', response.data);
                return '';
            }

            if (typeof data === 'string') {
                return data;
            }

            return data?.code || data?.Code || '';
        } catch (error) {
            console.error('[WeChat QR] Get Auth Code Error:', error.message);
            if (error.response) {
                console.error('[WeChat QR] Response status:', error.response.status);
                console.error('[WeChat QR] Response data:', JSON.stringify(error.response.data, null, 2));
            }
            return '';
        }
    }
}

module.exports = { WeChatQRLoginSession };
