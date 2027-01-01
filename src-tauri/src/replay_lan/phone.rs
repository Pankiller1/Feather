//! Independent inbound Replay channel. A phone never takes over the desktop
//! pairing slot, and the receiver only returns a pairing hello or a receipt.
use super::*;
use tokio::sync::oneshot;

const PORT: u16 = 43831;
const MAX_ARCHIVE: usize = 8 * 1024 * 1024;
type Receipt = oneshot::Sender<bool>;
type Pending = Arc<Mutex<Option<(String, oneshot::Sender<Receipt>)>>>;

#[derive(Default)]
pub struct PhoneReceiver(Mutex<Option<Listener>>);
struct Listener {
    _stop: oneshot::Sender<()>,
    pending: Pending,
}

#[tauri::command]
pub async fn echo_replay_phone_ack(
    window: WebviewWindow,
    state: State<'_, PhoneReceiver>,
    ticket: String,
) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("main window only".into());
    }
    let reply = {
        let active = state.0.lock().map_err(|_| "Replay unavailable")?;
        let Some(listener) = active.as_ref() else {
            return Ok(false);
        };
        let mut pending = listener.pending.lock().map_err(|_| "Replay unavailable")?;
        if pending.as_ref().is_none_or(|(id, _)| *id != ticket) {
            return Ok(false);
        }
        pending.take().unwrap().1
    };
    let (done, sent) = oneshot::channel();
    if reply.send(done).is_err() {
        return Ok(false);
    }
    Ok(sent.await.unwrap_or(false))
}

#[tauri::command]
pub fn echo_replay_phone_listen(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, PhoneReceiver>,
    session: String,
    key: String,
    hello: String,
) -> Result<String, String> {
    if window.label() != "main" {
        return Err("main window only".into());
    }
    let mut active = state.0.lock().map_err(|_| "Replay unavailable")?;
    *active = None;
    if session.is_empty() {
        return Ok(String::new());
    }
    if hello.len() > 512 {
        return Err("invalid pairing".into());
    }
    let bytes = hex::decode(key).map_err(|_| "invalid Replay key")?;
    let cipher = Aes256Gcm::new_from_slice(&bytes).map_err(|_| "invalid Replay key")?;
    let (stop, stopped) = oneshot::channel();
    let pending = Pending::default();
    *active = Some(Listener {
        _stop: stop,
        pending: pending.clone(),
    });
    tauri::async_runtime::spawn(async move {
        tokio::select! {
            _ = stopped => (),
            _ = listen(app, session, cipher, hello, pending) => (),
        }
    });
    let ip = crate::connect::detect_local_lan_ipv4();
    Ok(ip
        .parse()
        .ok()
        .filter(|v| private(*v))
        .map(|_: IpAddr| ip)
        .unwrap_or_default())
}

fn discovery(cipher: &Aes256Gcm, packet: &[u8]) -> Option<Vec<u8>> {
    if packet.len() != 16 + OVERHEAD + 8 || !packet.starts_with(b"FRA1") {
        return None;
    }
    let (challenge, proof) = packet.split_at(16);
    if open(cipher, challenge, proof).ok()? != b"discover" {
        return None;
    }
    seal(cipher, challenge, b"ready").ok()
}

async fn incoming(
    stream: &mut TcpStream,
    cipher: &Aes256Gcm,
    limit: usize,
) -> io::Result<(String, Vec<u8>)> {
    let local: [u8; 16] = rand::random();
    let mut remote = [0u8; 16];
    stream.write_all(&local).await?;
    stream.read_exact(&mut remote).await?;
    let request = [b"request".as_slice(), &remote, &local].concat();
    let response = [b"response".as_slice(), &remote, &local].concat();
    Ok((
        receive_limited(stream, cipher, &request, limit).await?,
        response,
    ))
}

async fn listen(
    app: AppHandle,
    session: String,
    cipher: Aes256Gcm,
    hello: String,
    pending: Pending,
) {
    let notify = |kind: &str, ticket: &str, data: &str| {
        app.emit_to(
            "main",
            "replay-phone",
            serde_json::json!({
                "session":session, "kind":kind, "ticket":ticket, "data":data,
            }),
        )
    };
    let mut retries = 0;
    let (udp, tcp) = loop {
        let addr = (Ipv4Addr::UNSPECIFIED, PORT);
        if let (Ok(udp), Ok(tcp)) = (UdpSocket::bind(addr).await, TcpListener::bind(addr).await) {
            break (udp, tcp);
        }
        retries += 1;
        if retries == 3 {
            let _ = notify("blocked", "", "");
        }
        sleep(Duration::from_millis(if retries < 3 { 100 } else { 3000 })).await;
    };
    let _ = notify("listening", "", "");
    let mut buf = [0; 64];
    let limit = if hello.is_empty() { MAX_ARCHIVE } else { 512 };
    let reply = if hello.is_empty() { "saved" } else { &hello };
    loop {
        tokio::select! {
            Ok((n, addr)) = udp.recv_from(&mut buf) => {
                if private(addr.ip()) {
                    if let Some(packet) = discovery(&cipher, &buf[..n]) {
                        let _ = udp.send_to(&packet, addr).await;
                    }
                }
            }
            Ok((mut stream, addr)) = tcp.accept() => {
                if !private(addr.ip()) { continue; }
                // Serialize imports. Only acknowledge after the active renderer
                // has validated the peer and committed the account's archive.
                let _ = timeout(Duration::from_secs(10), async {
                    let (data,aad) = incoming(&mut stream, &cipher, limit).await?;
                    let ticket = rand::random::<u128>().to_string();
                    let (tx,rx) = oneshot::channel();
                    *pending.lock().map_err(|_| invalid())? = Some((ticket.clone(), tx));
                    notify("incoming", &ticket, &data).map_err(|_| invalid())?;
                    let done = rx.await.map_err(|_| invalid())?;
                    let result = send(&mut stream, &cipher, &aad, reply).await;
                    let _ = done.send(result.is_ok());
                    result
                }).await;
                if let Ok(mut slot) = pending.lock() { *slot = None; }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    #[ignore = "requires an Android emulator sending the synthetic Replay fixture to 10.0.2.2"]
    async fn emulator_upload() {
        // Loopback only. The debug emulator connects to this Mac via 10.0.2.2.
        let server = TcpListener::bind(("127.0.0.1", PORT)).await.unwrap();
        let cipher = Aes256Gcm::new_from_slice(&[7; 32]).unwrap();
        println!("waiting for Android fixture");
        timeout(Duration::from_secs(60), async {
            let (mut socket, _) = server.accept().await.unwrap();
            let (data, aad) = incoming(&mut socket, &cipher, MAX_ARCHIVE).await.unwrap();
            let archive: serde_json::Value = serde_json::from_str(&data).unwrap();
            assert_eq!(archive["deviceId"], "mobile-test");
            assert_eq!(archive["totalPlays"], 3);
            assert_eq!(archive["details"]["test"]["song"]["title"], "听歌样例");
            send(&mut socket, &cipher, &aad, "saved").await.unwrap();
        })
        .await
        .unwrap();
    }

    #[tokio::test]
    async fn desktop_returns_only_the_receipt() {
        let server = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let address = server.local_addr().unwrap();
        let cipher = Aes256Gcm::new_from_slice(&[7; 32]).unwrap();
        let client = async {
            let socket = TcpStream::connect(address).await.unwrap();
            exchange(socket, true, &cipher, "mobile-stats")
                .await
                .unwrap()
        };
        let peer = async {
            let (mut socket, _) = server.accept().await.unwrap();
            let (data, aad) = incoming(&mut socket, &cipher, MAX_ARCHIVE).await.unwrap();
            assert_eq!(data, "mobile-stats");
            send(&mut socket, &cipher, &aad, "saved").await.unwrap();
        };
        let (receipt, ()) = tokio::join!(client, peer);
        assert_eq!(receipt, "saved");
    }

    #[test]
    fn discovery_requires_the_pair_key() {
        let cipher = Aes256Gcm::new_from_slice(&[3; 32]).unwrap();
        let header = b"FRA1123456789012";
        let mut packet = header.to_vec();
        packet.extend(seal(&cipher, header, b"discover").unwrap());
        let result = discovery(&cipher, &packet).unwrap();
        assert_eq!(open(&cipher, header, &result).unwrap(), b"ready");
        assert!(discovery(&Aes256Gcm::new_from_slice(&[4; 32]).unwrap(), &packet).is_none());
    }
}
