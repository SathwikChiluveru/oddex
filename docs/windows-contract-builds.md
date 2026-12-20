# Windows contract builds

A local verification on Windows used Rust 1.100.1 (GNU), portable MinGW, Agave CLI 4.3.2, and Agave platform tools v1.57. `cargo check --workspace` and `cargo test --workspace` passed on the host. Both programs also compiled with `cargo-build-sbf --manifest-path programs/<program>/Cargo.toml`. These checks do not establish on-chain correctness.

For the SBF build, the platform tools use an MSVC host compiler. In the absence of Visual C++ Build Tools, a local SDK and CRT were obtained using xwin unpack, and `CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER` pointed to the platform tools' `llvm/bin/lld-link.exe`. The `LIB` environment variable contained the x64 CRT, SDK UCRT, SDK desktop and store import library directories. xwin splat failed because creating a symlink required a Windows privilege; unpack mode provided the needed libraries without elevation. The tooling was installed under the user's temporary directory and platform tools under the normal Solana user cache.

The build produced Anchor configuration and deprecation warnings. It does not verify program deployment, security, or validator behavior. Do not deploy the placeholder program IDs or send funds to these drafts.
