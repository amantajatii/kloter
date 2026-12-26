.PHONY: build test lint
build:
	stellar contract build
test: build
	cargo test
lint: build
	cargo fmt --check
	cargo clippy --all-targets -- -D warnings
